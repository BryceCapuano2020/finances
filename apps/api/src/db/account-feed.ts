const ENDED = new Set(["USER_PERMISSION_REVOKED", "USER_ACCOUNT_REVOKED"]);

interface Feed {
  source: string;
  linked: number;
  item: string | null;
  error: string | null;
}

export const feedEnded = async (db: D1Database, accountId: string): Promise<boolean> => {
  const feed = await db
    .prepare(
      `SELECT a.source,
         EXISTS (SELECT 1 FROM plaid_account_links l WHERE l.monarch_account_id = a.id) AS linked,
         i.item_id AS item, i.error
       FROM accounts a
       LEFT JOIN plaid_item_accounts m ON m.account_id = a.id
       LEFT JOIN plaid_items i ON i.item_id = m.item_id
       WHERE a.id = ?`,
    )
    .bind(accountId)
    .first<Feed>();
  if (!feed) return false;
  if (feed.source === "plaid") return !feed.item || ENDED.has(feed.error ?? "");
  return feed.linked === 0;
};
