export const removeFlows = (db: D1Database, plaidIds: Iterable<string>) =>
  db
    .prepare("DELETE FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([...plaidIds]));

interface Listed {
  accountIds: string[];
  plaidIds: string[];
  earliest: ReadonlyMap<string, string>;
  start: string;
  today: string;
}

// Like a removed bank row, a stored flow the bank no longer lists goes. Only days the answer covers
// count: the whole window where the bank has reached back past it, else from its earliest row.
export const removeUnlisted = (
  db: D1Database,
  { accountIds, plaidIds, earliest, start, today }: Listed,
) => {
  const kept = JSON.stringify(plaidIds);
  return accountIds.map((id) =>
    db
      .prepare(
        `DELETE FROM investment_flows
         WHERE account_id = ?1 AND date <= ?5
           AND date >= COALESCE((SELECT ?2 FROM plaid_account_listings
             WHERE account_id = ?1 AND deposits_known_since < ?2), ?3)
           AND plaid_id NOT IN (SELECT value FROM json_each(?4))`,
      )
      .bind(id, start, earliest.get(id) ?? null, kept, today),
  );
};
