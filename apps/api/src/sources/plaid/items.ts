import { closeQuietAlerts } from "../../checks/closing.ts";
import type { ItemPatch } from "./health.ts";
import type { TokenVault } from "./vault.ts";

export type ItemStatus = "preview" | "linking" | "live" | "paused";

interface Row {
  item_id: string;
  institution_name: string;
  institution_id: string | null;
  access_token_enc: string;
  cursor: string | null;
  products: string | null;
  error: string | null;
  status: ItemStatus;
  consent_expires_at: string | null;
  last_synced_at: string | null;
  sync_requested_at: string | null;
  history_ready: number;
  new_accounts: number;
  dated_by_purchase: number;
  created_at: string;
  waiting?: number;
  matching?: number;
  awaiting?: string | null;
}

export interface PlaidItem {
  itemId: string;
  institutionName: string;
  accessToken: string;
  cursor: string | null;
  products: string[] | null;
  status: ItemStatus;
  datedByPurchase: boolean;
}

export interface PublicItem {
  itemId: string;
  institutionName: string;
  error: string | null;
  createdAt: string;
  status: ItemStatus;
  consentExpiresAt: string | null;
  lastSyncedAt: string | null;
  syncRequested: boolean;
  historyReady: boolean;
  newAccounts: boolean;
  waiting?: true;
  matching?: true;
  awaiting?: string[];
}

export interface NewItem {
  itemId: string;
  institutionName: string;
  institutionId: string | null;
  accessToken: string;
  status: ItemStatus;
}

const toPublic = (r: Row): PublicItem => ({
  itemId: r.item_id,
  institutionName: r.institution_name,
  error: r.error,
  createdAt: r.created_at,
  status: r.status,
  consentExpiresAt: r.consent_expires_at,
  lastSyncedAt: r.last_synced_at,
  syncRequested: r.sync_requested_at !== null,
  historyReady: r.history_ready === 1,
  newAccounts: r.new_accounts === 1,
  ...(r.waiting === 1 && { waiting: true }),
  ...(r.matching === 1 && { matching: true }),
  ...(r.awaiting && r.awaiting !== "[]" && { awaiting: JSON.parse(r.awaiting) as string[] }),
});

const PATCH_COLUMNS: Record<keyof ItemPatch, string> = {
  error: "error",
  consentExpiresAt: "consent_expires_at",
  historyReady: "history_ready",
  newAccounts: "new_accounts",
};

const patchValue = (value: ItemPatch[keyof ItemPatch]) =>
  typeof value === "boolean" ? Number(value) : value;

export const plaidItems = (db: D1Database, vault: TokenVault) => {
  const withToken = async (r: Row): Promise<PlaidItem> => ({
    itemId: r.item_id,
    institutionName: r.institution_name,
    accessToken: await vault.open(r.access_token_enc),
    cursor: r.cursor,
    products: r.products ? (JSON.parse(r.products) as string[]) : null,
    status: r.status,
    datedByPurchase: r.dated_by_purchase === 1,
  });
  const row = (itemId: string) =>
    db.prepare("SELECT * FROM plaid_items WHERE item_id = ?").bind(itemId).first<Row>();

  return {
    async withTokens(): Promise<PlaidItem[]> {
      const { results } = await db
        .prepare("SELECT * FROM plaid_items ORDER BY created_at")
        .all<Row>();
      return Promise.all(results.map(withToken));
    },
    async get(itemId: string): Promise<PlaidItem | null> {
      const found = await row(itemId);
      return found ? withToken(found) : null;
    },
    async list(): Promise<PublicItem[]> {
      const { results } = await db
        .prepare(
          `SELECT i.*,
             EXISTS (SELECT 1 FROM plaid_held_accounts h WHERE h.item_id = i.item_id
               AND h.matched_at IS NULL AND h.dismissed_at IS NULL AND h.answer_json IS NULL
               AND h.no_balance IS NULL) AS waiting,
             EXISTS (SELECT 1 FROM plaid_link_steps s WHERE s.item_id = i.item_id
               AND s.session_id IS NOT NULL) AS matching,
             (SELECT json_group_array(waiting_name) FROM plaid_held_accounts h
               WHERE h.item_id = i.item_id AND h.no_balance = 1 AND h.waiting_name IS NOT NULL
               AND h.matched_at IS NULL AND h.dismissed_at IS NULL) AS awaiting
           FROM plaid_items i ORDER BY created_at`,
        )
        .all<Row>();
      return results.map(toPublic);
    },
    async accessToken(itemId: string): Promise<string | null> {
      const found = await row(itemId);
      return found ? vault.open(found.access_token_enc) : null;
    },
    async byInstitution(institutionId: string): Promise<string | null> {
      const found = await db
        .prepare("SELECT item_id FROM plaid_items WHERE institution_id = ?")
        .bind(institutionId)
        .first<{ item_id: string }>();
      return found?.item_id ?? null;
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
    /** The day the bank's answer last held these accounts. */
    async markListed(accountIds: string[], day: string) {
      if (accountIds.length === 0) return;
      await db.batch(
        accountIds.map((id) =>
          db
            .prepare(
              `INSERT INTO plaid_account_listings (account_id, listed_on) VALUES (?, ?)
               ON CONFLICT(account_id) DO UPDATE SET listed_on = excluded.listed_on`,
            )
            .bind(id, day),
        ),
      );
    },
    /** The connection's accounts, each with the last day an answer held it. */
    async listings(itemId: string): Promise<{ id: string; listedOn: string | null }[]> {
      const { results } = await db
        .prepare(
          `SELECT m.account_id AS id, l.listed_on AS listedOn FROM plaid_item_accounts m
           LEFT JOIN plaid_account_listings l ON l.account_id = m.account_id WHERE m.item_id = ?`,
        )
        .bind(itemId)
        .all<{ id: string; listedOn: string | null }>();
      return results;
    },
    async accountIds(itemId: string): Promise<string[]> {
      const { results } = await db
        .prepare("SELECT account_id FROM plaid_item_accounts WHERE item_id = ?")
        .bind(itemId)
        .all<{ account_id: string }>();
      return results.map((r) => r.account_id);
    },
    async add(item: NewItem, now: string) {
      await db
        .prepare(
          `INSERT INTO plaid_items (item_id, institution_name, institution_id, access_token_enc, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(item_id) DO UPDATE SET institution_name = excluded.institution_name,
             institution_id = excluded.institution_id, access_token_enc = excluded.access_token_enc,
             status = excluded.status, products = NULL, error = NULL, updated_at = excluded.updated_at`,
        )
        .bind(
          item.itemId,
          item.institutionName,
          item.institutionId,
          await vault.seal(item.accessToken),
          item.status,
          now,
          now,
        )
        .run();
    },
    // An empty answer is not stored, so it is asked again.
    async setProducts(itemId: string, products: string[]) {
      if (products.length === 0) return;
      await db
        .prepare("UPDATE plaid_items SET products = ? WHERE item_id = ?")
        .bind(JSON.stringify(products), itemId)
        .run();
    },
    async saveCursor(itemId: string, cursor: string | null, now: string) {
      await db
        .prepare("UPDATE plaid_items SET cursor = ?, updated_at = ? WHERE item_id = ?")
        .bind(cursor, now, itemId)
        .run();
    },
    async markDatedByPurchase(itemId: string) {
      await db
        .prepare("UPDATE plaid_items SET dated_by_purchase = 1 WHERE item_id = ?")
        .bind(itemId)
        .run();
    },
    async markSynced(itemId: string, now: string) {
      await db
        .prepare("UPDATE plaid_items SET last_synced_at = ?, updated_at = ? WHERE item_id = ?")
        .bind(now, now, itemId)
        .run();
    },
    async setError(itemId: string, error: string | null, now: string) {
      await db
        .prepare("UPDATE plaid_items SET error = ?, updated_at = ? WHERE item_id = ?")
        .bind(error, now, itemId)
        .run();
    },
    rewound: (itemId: string, cursor: string | null, now: string) =>
      db
        .prepare(
          "UPDATE plaid_items SET cursor = ?, status = 'paused', updated_at = ? WHERE item_id = ?",
        )
        .bind(cursor, now, itemId),
    async setStatus(itemId: string, status: ItemStatus, now: string) {
      await db
        .prepare("UPDATE plaid_items SET status = ?, updated_at = ? WHERE item_id = ?")
        .bind(status, now, itemId)
        .run();
    },
    async patch(itemId: string, patch: ItemPatch, now: string) {
      const keys = Object.keys(patch) as (keyof ItemPatch)[];
      if (keys.length === 0) return;
      await db
        .prepare(
          `UPDATE plaid_items SET ${keys.map((k) => `${PATCH_COLUMNS[k]} = ?`).join(", ")}, updated_at = ?
           WHERE item_id = ?`,
        )
        .bind(...keys.map((k) => patchValue(patch[k])), now, itemId)
        .run();
    },
    async requestSync(itemId: string, now: string) {
      await db
        .prepare("UPDATE plaid_items SET sync_requested_at = ? WHERE item_id = ?")
        .bind(now, itemId)
        .run();
    },
    async requestStale(cutoff: string, now: string) {
      await db
        .prepare(
          `UPDATE plaid_items SET sync_requested_at = ?
           WHERE status = 'live' AND sync_requested_at IS NULL
             AND (last_synced_at IS NULL OR last_synced_at < ?)`,
        )
        .bind(now, cutoff)
        .run();
    },
    async nextRequested(): Promise<{ itemId: string; requestedAt: string } | null> {
      const found = await db
        .prepare(
          `SELECT item_id, sync_requested_at FROM plaid_items
           WHERE status = 'live' AND sync_requested_at IS NOT NULL
           ORDER BY sync_requested_at, item_id LIMIT 1`,
        )
        .first<{ item_id: string; sync_requested_at: string }>();
      return found ? { itemId: found.item_id, requestedAt: found.sync_requested_at } : null;
    },
    async claim(itemId: string, requestedAt: string): Promise<boolean> {
      const result = await db
        .prepare(
          "UPDATE plaid_items SET sync_requested_at = NULL WHERE item_id = ? AND sync_requested_at = ?",
        )
        .bind(itemId, requestedAt)
        .run();
      return result.meta.changes === 1;
    },
    async remove(itemId: string) {
      await db.batch([
        db.prepare("DELETE FROM plaid_item_accounts WHERE item_id = ?").bind(itemId),
        db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId),
        db.prepare("DELETE FROM plaid_held_accounts WHERE item_id = ?").bind(itemId),
        db.prepare("DELETE FROM plaid_kept_removals WHERE item_id = ?").bind(itemId),
        db.prepare("DELETE FROM plaid_items WHERE item_id = ?").bind(itemId),
        closeQuietAlerts(db),
      ]);
    },
  };
};

export type PlaidItems = ReturnType<typeof plaidItems>;
