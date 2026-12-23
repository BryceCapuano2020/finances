import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { BANK_ID_PREFIX } from "../sync/types.ts";
import { amountGroup, IMPORTED_ID_PREFIX, neverPostedIds, POST_DAYS } from "./never-posted.ts";

const EVIDENCE_LIMIT = 400;

type Run = { rows: Transaction[]; bank: IsoDate; imported: IsoDate };

const linkedRuns = (rows: Transaction[]): Transaction[][] => {
  const runs: Run[] = [];
  for (const t of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const since = addDays(t.date, -POST_DAYS);
    const own = t.id.startsWith(BANK_ID_PREFIX) ? "bank" : "imported";
    const other = own === "bank" ? "imported" : "bank";
    let near = runs.length;
    while (near && ((runs[near - 1] as Run).rows.at(-1)?.date ?? "") >= since) near--;
    const at = runs.findIndex((run, i) => i >= near && run[other] >= since);
    const [run = { rows: [], bank: "", imported: "" }, ...rest] = at < 0 ? [] : runs.splice(at);
    for (const next of rest) {
      run.rows.push(...next.rows);
      if (next.bank > run.bank) run.bank = next.bank;
      if (next.imported > run.imported) run.imported = next.imported;
    }
    run.rows.push(t);
    run[own] = t.date;
    runs.push(run);
  }
  return runs.map((run) => run.rows.sort((a, b) => a.date.localeCompare(b.date)));
};

/**
 * The older rows that travel with a loaded year. The rule pairs imported rows with bank rows of one
 * account and amount, so a row can only change the tag of a row in its own linked run. A run that
 * reaches the loaded year goes whole or the server judges its group, then older pending runs follow,
 * newest first, while they fit.
 */
export const postingEvidence = (full: Snapshot, from: IsoDate, limit = EVIDENCE_LIMIT) => {
  const imported = (t: Transaction) => t.id.startsWith(IMPORTED_ID_PREFIX);
  const bankRow = (t: Transaction) => t.id.startsWith(BANK_ID_PREFIX);
  const plaid = new Set(full.accounts.filter((a) => a.source === "plaid").map((a) => a.id));
  const accounts = new Set(
    full.transactions
      .filter((t) => t.pending && imported(t) && plaid.has(t.accountId))
      .map((t) => t.accountId),
  );
  const taken = new Set(full.mergedKeepIds);
  const anchors = new Map<string, { first: Transaction; last?: Transaction | undefined }>();
  const groups = new Map<string, Transaction[]>();
  for (const t of full.transactions) {
    if (!accounts.has(t.accountId) || !(imported(t) || bankRow(t))) continue;
    if (bankRow(t)) {
      const { first = t, last } = anchors.get(t.accountId) ?? {};
      const before = t.date < from && (!last || t.date > last.date) ? t : last;
      anchors.set(t.accountId, { first: t.date < first.date ? t : first, last: before });
      if (taken.has(t.id)) continue;
    }
    const group = groups.get(amountGroup(t));
    if (group) group.push(t);
    else groups.set(amountGroup(t), [t]);
  }
  const reach = addDays(from, -POST_DAYS);
  const lastDate = (rows: Transaction[]) => rows.at(-1)?.date ?? "";
  const near: { key: string; rows: Transaction[] }[] = [];
  const past: typeof near = [];
  for (const [key, group] of groups) {
    const reaching: Transaction[] = [];
    for (const run of linkedRuns(group)) {
      const older = run.filter((t) => t.date < from);
      if (lastDate(older) >= reach) reaching.push(...older);
      else if (older.some((t) => t.pending && imported(t))) past.push({ key, rows: older });
    }
    if (reaching.length) near.push({ key, rows: reaching });
  }
  const needed = new Set(
    [...anchors.values()]
      .flatMap(({ first, last }) => (last ? [first, last] : [first]))
      .filter((t) => t.date < from),
  );
  const long = new Set<string>();
  let left = false;
  let room = limit;
  const send = (rows: Transaction[]) => {
    if (rows.length > room) return false;
    room -= rows.length;
    for (const t of rows) needed.add(t);
    return true;
  };
  near.sort((a, b) => a.rows.length - b.rows.length || a.key.localeCompare(b.key));
  for (const { key, rows } of near) if (!send(rows)) long.add(key);
  past.sort((a, b) => lastDate(b.rows).localeCompare(lastDate(a.rows)));
  for (const { key, rows } of past) if (long.has(key) || !send(rows)) left = true;
  return { evidence: [...needed], long, left: left || long.size > 0 };
};

/** The never posted rows the browser cannot work out from the rows it holds. */
export const serverVerdict = (
  full: Snapshot,
  held: Transaction[],
  { long, left }: { long: ReadonlySet<string>; left: boolean },
) => {
  const seen = new Set(held.map((t) => t.id));
  const never = neverPostedIds(full);
  const unposted = full.transactions
    .filter((t) => never.has(t.id) && (long.has(amountGroup(t)) || !seen.has(t.id)))
    .map((t) => t.id);
  return left ? { groups: [...long], unposted } : undefined;
};

export const editWithEvidence = <
  T extends { id: string },
  S extends { transactions: T[]; evidence?: T[] },
>(
  snapshot: S,
  change: (all: S) => S,
): S => {
  const { evidence } = snapshot;
  if (!evidence?.length) return change(snapshot);
  const held = new Set(evidence.map((t) => t.id));
  const next = change({ ...snapshot, transactions: [...snapshot.transactions, ...evidence] });
  return {
    ...next,
    transactions: next.transactions.filter((t) => !held.has(t.id)),
    evidence: next.transactions.filter((t) => held.has(t.id)),
  };
};
