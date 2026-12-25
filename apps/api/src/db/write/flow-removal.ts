import { byIds, changeLog } from "../changes/capture.ts";

export const removeFlows = (db: D1Database, plaidIds: Iterable<string>) =>
  db
    .prepare("DELETE FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([...plaidIds]));

interface Listed {
  seen: string[];
  earliest: ReadonlyMap<string, string>;
  floor: string;
  today: string;
  at: string;
}

// Like a removed bank row, a stored flow the bank no longer lists goes, and the change log says so.
// A bank may remember less than it was asked, or cut its oldest day, so only later days are judged.
// Below the floor a row listed again is not stored, so the old one stays.
export const removeUnlisted = async (
  db: D1Database,
  { seen, earliest, floor, today, at }: Listed,
) => {
  const { results } = await db
    .prepare(
      `SELECT f.plaid_id FROM json_each(?1) a JOIN investment_flows f ON f.account_id = a.key
       WHERE f.date > a.value AND f.date >= ?2 AND f.date <= ?3
         AND f.plaid_id NOT IN (SELECT value FROM json_each(?4))`,
    )
    .bind(JSON.stringify(Object.fromEntries(earliest)), floor, today, JSON.stringify(seen))
    .all<{ plaid_id: string }>();
  const gone = results.map((r) => r.plaid_id);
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
