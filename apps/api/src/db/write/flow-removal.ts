export const removeFlows = (db: D1Database, plaidIds: Iterable<string>) =>
  db
    .prepare("DELETE FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([...plaidIds]));

interface Listed {
  accountIds: string[];
  plaidIds: string[];
  earliest: ReadonlyMap<string, string>;
  floor: string;
  today: string;
}

// Like a removed bank row, a stored flow the bank no longer lists goes. A bank may remember less
// than it was asked, so only days from the answer's earliest row are known to be covered. Below the
// floor a row listed again is not stored, so the old one stays.
export const removeUnlisted = (
  db: D1Database,
  { accountIds, plaidIds, earliest, floor, today }: Listed,
) => {
  const kept = JSON.stringify(plaidIds);
  return accountIds.map((id) =>
    db
      .prepare(
        `DELETE FROM investment_flows
         WHERE account_id = ? AND date >= max(?, ?) AND date <= ?
           AND plaid_id NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(id, earliest.get(id) ?? null, floor, today, kept),
  );
};
