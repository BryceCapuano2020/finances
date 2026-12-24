import { pairId } from "@finances/core";
import { type TransferPairRow, toTransferPair } from "../ledger-rows.ts";

const OF_RECORD = (field: string) => `json_extract(r.after_json, '$.${field}')`;

const PAIRS = `SELECT id, out_id, in_id, confirmed, 0 AS dismissed FROM transfer_pairs
    WHERE dismissed = 0
  UNION ALL SELECT '', out_id, in_id, 0, 1 FROM transfer_pairs WHERE dismissed = 1
  UNION ALL SELECT '', out_id, in_id, 0, 1 FROM (
    SELECT ${OF_RECORD("out_id")} AS out_id, ${OF_RECORD("in_id")} AS in_id,
      ${OF_RECORD("dismissed")} AS dismissed, MAX(b.seq)
    FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
    WHERE r.tbl = 'transfer_pairs' AND r.after_json IS NOT NULL AND b.undone_by IS NULL
      AND b.undoes IS NULL AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
    GROUP BY 1, 2
  ) WHERE dismissed = 1
  ORDER BY id`;

export const readTransferPairs = async (db: D1Database) => {
  const { results } = await db.prepare(PAIRS).all<TransferPairRow & { dismissed: number }>();
  const dismissed = results.filter((r) => r.dismissed === 1);
  return {
    transferPairs: results.filter((r) => r.dismissed === 0).map(toTransferPair),
    rejectedPairIds: [...new Set(dismissed.map((r) => pairId(r.out_id, r.in_id)))],
  };
};
