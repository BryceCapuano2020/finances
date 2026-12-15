export const relatedIds = async (db: D1Database, transactionIds: string[]) => {
  if (transactionIds.length === 0) return { pairIds: [], linkIds: [] };
  const ids = JSON.stringify(transactionIds);
  const [pairs, links] = await Promise.all([
    db
      .prepare(
        `SELECT id FROM transfer_pairs WHERE out_id IN (SELECT value FROM json_each(?1))
           OR in_id IN (SELECT value FROM json_each(?1))`,
      )
      .bind(ids)
      .all<{ id: string }>(),
    db
      .prepare(
        `SELECT id FROM payback_links WHERE charge_id IN (SELECT value FROM json_each(?1))
           OR payback_id IN (SELECT value FROM json_each(?1))`,
      )
      .bind(ids)
      .all<{ id: string }>(),
  ]);
  return {
    pairIds: pairs.results.map((r) => r.id),
    linkIds: links.results.map((r) => r.id),
  };
};
