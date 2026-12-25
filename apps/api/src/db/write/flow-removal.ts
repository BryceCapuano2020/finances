import { byIds, changeLog } from "../changes/capture.ts";

export const removeFlows = (db: D1Database, plaidIds: Iterable<string>) =>
  db
    .prepare("DELETE FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([...plaidIds]));

interface Listed {
  seen: string[];
  flows: readonly Flow[];
  earliest: ReadonlyMap<string, string>;
  floor: string;
  today: string;
  at: string;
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
  const spare = new Map<string, number>();
  for (const f of flows.filter((flow) => !stored.has(flow.plaidId))) {
    const key = keyOf(f.accountId, f.date, f.amountCents);
    spare.set(key, (spare.get(key) ?? 0) + 1);
  }
  return spare;
};

export const removeUnlisted = async (
  db: D1Database,
  { seen, flows, earliest, floor, today, at }: Listed,
) => {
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
  const replaced = (row: Unseen) => {
    const key = keyOf(row.account_id, row.date, row.amount_cents);
    const left = spare.get(key) ?? 0;
    spare.set(key, left - 1);
    return left > 0;
  };
  const gone = results
    .filter((row) => (row.date > row.after && row.date >= floor) || replaced(row))
    .map((row) => row.plaid_id);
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
