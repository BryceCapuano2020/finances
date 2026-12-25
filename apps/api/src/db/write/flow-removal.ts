export const removeFlows = (db: D1Database, plaidIds: Iterable<string>) =>
  db
    .prepare("DELETE FROM investment_flows WHERE plaid_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify([...plaidIds]));
