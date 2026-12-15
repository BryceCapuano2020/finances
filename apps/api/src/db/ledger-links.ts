import { relatedIds } from "./related-ids.ts";

export interface LedgerLinks {
  transactionLinks(ids: string[]): Promise<{ pair_ids: string[]; link_ids: string[] }>;
}

export const ledgerLinks = (db: D1Database): LedgerLinks => ({
  async transactionLinks(ids) {
    const { pairIds, linkIds } = await relatedIds(db, ids);
    return { pair_ids: pairIds, link_ids: linkIds };
  },
});
