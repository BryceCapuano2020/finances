import { byIds, changeLog } from "../changes/capture.ts";

export const removeFlows = (db: D1Database, plaidIds: Iterable<string>) =>
  db
    .prepare("DELETE FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([...plaidIds]));

interface Listed {
  seen: string[];
  flows: readonly Flow[];
  earliest: ReadonlyMap<string, string>;
  floors: ReadonlyMap<string, string>;
  today: string;
  at: string;
  removes: boolean;
  quiet: { accounts: readonly string[]; since: string };
}

interface Flow {
  plaidId: string;
  accountId: string;
  date: string;
  amountCents: number;
}

interface Unseen {
  plaid_id: string;
  account_id: string;
  date: string;
  amount_cents: number;
  after: string;
}

const keyOf = (account: string, date: string, cents: number) => `${account} ${date} ${cents}`;

const newcomers = async (db: D1Database, flows: readonly Flow[]) => {
  const { results } = await db
    .prepare(
      "SELECT plaid_id FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))",
    )
    .bind(JSON.stringify(flows.map((f) => f.plaidId)))
    .all<{ plaid_id: string }>();
  const stored = new Set(results.map((r) => r.plaid_id));
  const spare = new Map<string, string[]>();
  for (const f of flows.filter((flow) => !stored.has(flow.plaidId))) {
    const key = keyOf(f.accountId, f.date, f.amountCents);
    spare.set(key, [...(spare.get(key) ?? []), f.plaidId]);
  }
  return spare;
};

const removal = (db: D1Database, gone: string[], at: string) => {
  if (gone.length === 0) return [];
  const id = crypto.randomUUID();
  const log = changeLog(db, { kind: "sync", source: "plaid" }, () => at);
  return [
    ...log.logged([byIds("investment_flows", gone)], [removeFlows(db, gone)], {
      id,
      counts: { added: 0, updated: 0, removed: gone.length },
    }),
    db.prepare("UPDATE change_batches SET summary = 'Removed by the bank' WHERE id = ?").bind(id),
  ];
};

const listedAgain = (db: D1Database, seen: string[]) =>
  db
    .prepare(
      `UPDATE investment_flows SET missed_on = NULL
       WHERE missed_on IS NOT NULL AND plaid_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(seen));

// An answer with no row of an account says nothing about how far back it reaches for that account,
// so a row it leaves out is only marked, and removed when a later day's answer leaves it out too.
// The bank's earliest row of any account is as far back as such an answer can speak.
const missing = async (db: D1Database, { seen, quiet, earliest, today }: Listed) => {
  const [reach] = [...earliest.values()].sort();
  const accounts = quiet.accounts.filter((id) => !earliest.has(id));
  if (reach === undefined || accounts.length === 0) return { gone: [], marks: [] };
  const since = reach > quiet.since ? reach : quiet.since;
  const { results } = await db
    .prepare(
      `SELECT plaid_id, missed_on FROM investment_flows
       WHERE account_id IN (SELECT value FROM json_each(?1)) AND date >= ?2 AND date <= ?3
         AND plaid_id NOT IN (SELECT value FROM json_each(?4))`,
    )
    .bind(JSON.stringify(accounts), since, today, JSON.stringify(seen))
    .all<{ plaid_id: string; missed_on: string | null }>();
  const first = results.filter((r) => r.missed_on === null).map((r) => r.plaid_id);
  return {
    gone: results.filter((r) => r.missed_on !== null && r.missed_on < today).map((r) => r.plaid_id),
    marks: [
      db
        .prepare(
          `UPDATE investment_flows SET missed_on = ?
           WHERE plaid_id IN (SELECT value FROM json_each(?))`,
        )
        .bind(today, JSON.stringify(first)),
    ],
  };
};

export const settleUnlisted = async (db: D1Database, listed: Listed) => {
  const { seen, flows, earliest, floors, today, at, removes } = listed;
  const { results } = await db
    .prepare(
      `SELECT f.plaid_id, f.account_id, f.date, f.amount_cents, a.value AS after
       FROM json_each(?1) a JOIN investment_flows f ON f.account_id = a.key
       WHERE f.date >= a.value AND f.date <= ?2
         AND f.plaid_id NOT IN (SELECT value FROM json_each(?3))`,
    )
    .bind(JSON.stringify(Object.fromEntries(earliest)), today, JSON.stringify(seen))
    .all<Unseen>();
  const spare = await newcomers(db, flows);
  const replacement = (row: Unseen) =>
    spare.get(keyOf(row.account_id, row.date, row.amount_cents))?.shift();
  const again = listedAgain(db, seen);
  if (!removes)
    return {
      writes: [again],
      skipped: new Set(results.flatMap((row) => replacement(row) ?? [])),
    };
  const gone = results.filter(
    (row) =>
      (row.date > row.after && row.date >= (floors.get(row.account_id) ?? "")) ||
      replacement(row) !== undefined,
  );
  const unlisted = await missing(db, listed);
  const ids = new Set([...gone.map((row) => row.plaid_id), ...unlisted.gone]);
  return {
    writes: [again, ...unlisted.marks, ...removal(db, [...ids], at)],
    skipped: new Set<string>(),
  };
};
