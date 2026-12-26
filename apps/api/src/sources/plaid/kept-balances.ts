import { type ReplaceAccount, todayIso } from "@finances/core";
import type { KeptBalance } from "../../db/write/kept-balances.ts";

export type { KeptBalance };

export const keptBalances = async (
  db: D1Database,
  accounts: string[],
  timeZone: string | undefined,
) => {
  const { results } = await db
    .prepare(
      `SELECT json_extract(r.key_json, '$[0]') AS account, json_extract(r.key_json, '$[1]') AS day,
         json_extract(r.before_json, '$.balance_cents') AS cents, t.at AS linkedAt
       FROM change_rows r
       JOIN change_batches u ON u.id = r.batch_id
       JOIN change_batches t ON t.id = u.undoes
       WHERE r.tbl = 'account_balances' AND r.after_json IS NULL AND r.before_json IS NOT NULL
         AND u.undone_by IS NULL AND t.session_id LIKE 'link:%'
         AND json_extract(r.key_json, '$[0]') IN (SELECT value FROM json_each(?))
       ORDER BY u.seq`,
    )
    .bind(JSON.stringify(accounts))
    .all<KeptBalance & { linkedAt: string }>();
  const latest = new Map<string, KeptBalance>();
  for (const { linkedAt, ...kept } of results)
    if (kept.day >= todayIso(new Date(linkedAt), timeZone))
      latest.set(`${kept.account} ${kept.day}`, kept);
  return [...latest.values()].sort((a, b) => a.day.localeCompare(b.day));
};

export const replacedSince = (replaced: ReplaceAccount[], kept: KeptBalance[]): ReplaceAccount[] =>
  replaced.map((input) => ({
    ...input,
    on: kept.find((k) => input.parts.includes(k.account))?.day ?? input.on,
  }));
