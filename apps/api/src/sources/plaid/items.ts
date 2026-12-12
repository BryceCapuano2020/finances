import type { TokenVault } from "./vault.ts";

interface Row {
  item_id: string;
  institution_name: string;
  access_token_enc: string;
  cursor: string | null;
  products: string | null;
  error: string | null;
  created_at: string;
}

export interface PlaidItem {
  itemId: string;
  institutionName: string;
  accessToken: string;
  cursor: string | null;
  products: string[] | null;
}

export interface PublicItem {
  itemId: string;
  institutionName: string;
  error: string | null;
  createdAt: string;
}

export const plaidItems = (db: D1Database, vault: TokenVault) => ({
  async withTokens(): Promise<PlaidItem[]> {
    const { results } = await db
      .prepare("SELECT * FROM plaid_items ORDER BY created_at")
      .all<Row>();
    return Promise.all(
      results.map(async (r) => ({
        itemId: r.item_id,
        institutionName: r.institution_name,
        accessToken: await vault.open(r.access_token_enc),
        cursor: r.cursor,
        products: r.products ? (JSON.parse(r.products) as string[]) : null,
      })),
    );
  },
  async list(): Promise<PublicItem[]> {
    const { results } = await db
      .prepare(
        "SELECT item_id, institution_name, error, created_at FROM plaid_items ORDER BY created_at",
      )
      .all<Row>();
    return results.map((r) => ({
      itemId: r.item_id,
      institutionName: r.institution_name,
      error: r.error,
      createdAt: r.created_at,
    }));
  },
  async accessToken(itemId: string): Promise<string | null> {
    const row = await db
      .prepare("SELECT access_token_enc FROM plaid_items WHERE item_id = ?")
      .bind(itemId)
      .first<Row>();
    return row ? vault.open(row.access_token_enc) : null;
  },
  async linkAccounts(itemId: string, accountIds: string[]) {
    if (accountIds.length === 0) return;
    await db.batch(
      accountIds.map((id) =>
        db
          .prepare(
            `INSERT INTO plaid_item_accounts (account_id, item_id) VALUES (?, ?)
             ON CONFLICT(account_id) DO UPDATE SET item_id = excluded.item_id`,
          )
          .bind(id, itemId),
      ),
    );
  },
  async accountIds(itemId: string): Promise<string[]> {
    const { results } = await db
      .prepare("SELECT account_id FROM plaid_item_accounts WHERE item_id = ?")
      .bind(itemId)
      .all<{ account_id: string }>();
    return results.map((r) => r.account_id);
  },
  async add(itemId: string, institutionName: string, accessToken: string, now: string) {
    await db
      .prepare(
        `INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(item_id) DO UPDATE SET institution_name = excluded.institution_name,
           access_token_enc = excluded.access_token_enc, products = NULL, error = NULL, updated_at = excluded.updated_at`,
      )
      .bind(itemId, institutionName, await vault.seal(accessToken), now, now)
      .run();
  },
  async setProducts(itemId: string, products: string[]) {
    await db
      .prepare("UPDATE plaid_items SET products = ? WHERE item_id = ?")
      .bind(JSON.stringify(products), itemId)
      .run();
  },
  async saveCursor(itemId: string, cursor: string, now: string) {
    await db
      .prepare("UPDATE plaid_items SET cursor = ?, updated_at = ? WHERE item_id = ?")
      .bind(cursor, now, itemId)
      .run();
  },
  async setError(itemId: string, error: string | null, now: string) {
    await db
      .prepare("UPDATE plaid_items SET error = ?, updated_at = ? WHERE item_id = ?")
      .bind(error, now, itemId)
      .run();
  },
  async remove(itemId: string) {
    await db.batch([
      db.prepare("DELETE FROM plaid_item_accounts WHERE item_id = ?").bind(itemId),
      db.prepare("DELETE FROM plaid_items WHERE item_id = ?").bind(itemId),
    ]);
  },
});

export type PlaidItems = ReturnType<typeof plaidItems>;
