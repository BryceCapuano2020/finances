import { relatedIds } from "./related-ids.ts";

export interface LedgerLinks {
  transactionLinks(ids: string[]): Promise<{ pair_ids: string[]; link_ids: string[] }>;
  linkedTo(ids: string[]): Promise<string[]>;
  storedPaybacks(paybackIds: string[]): Promise<{ chargeId: string; paybackId: string }[]>;
}

export const ledgerLinks = (db: D1Database): LedgerLinks => ({
  async transactionLinks(ids) {
    const { pairIds, linkIds } = await relatedIds(db, ids);
    return { pair_ids: pairIds, link_ids: linkIds };
  },
  async linkedTo(ids) {
    const { results } = await db
      .prepare(
        `WITH asked AS (SELECT value FROM json_each(?1)),
         ties(a, b) AS (SELECT out_id, in_id FROM transfer_pairs
           UNION ALL SELECT charge_id, payback_id FROM payback_links)
         SELECT b AS id FROM ties WHERE a IN asked UNION SELECT a FROM ties WHERE b IN asked`,
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>();
    return results.map((r) => r.id);
  },
  async storedPaybacks(paybackIds) {
    const { results } = await db
      .prepare(
        `SELECT charge_id AS chargeId, payback_id AS paybackId FROM payback_links
         WHERE dismissed = 0 AND payback_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(paybackIds))
      .all<{ chargeId: string; paybackId: string }>();
    return results;
  },
});
