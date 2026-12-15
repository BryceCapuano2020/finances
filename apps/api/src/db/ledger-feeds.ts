import { relatedIds } from "./related-ids.ts";

export interface LedgerFeeds {
  liveFeeds(): Promise<string[]>;
  transactionLinks(ids: string[]): Promise<{ pair_ids: string[]; link_ids: string[] }>;
}

export const ledgerFeeds = (db: D1Database): LedgerFeeds => ({
  async liveFeeds() {
    const found = await db
      .prepare("SELECT id FROM accounts WHERE source = 'plaid' AND closed_on IS NULL")
      .all<{ id: string }>();
    return found.results.map((r) => r.id);
  },
  async transactionLinks(ids) {
    const { pairIds, linkIds } = await relatedIds(db, ids);
    return { pair_ids: pairIds, link_ids: linkIds };
  },
});
