import type { PlaidItem, PlaidItems } from "./items.ts";
import { type ConfirmDeps, startHeldLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";

const TRY_AGAIN = new Set(["History is still loading", "Linking is running"]);

export const carryOutAnswers = async (
  deps: ConfirmDeps & { items: PlaidItems },
  item: PlaidItem,
  listed: { id: string }[],
) => {
  const { results } = await deps.db
    .prepare(
      `SELECT account_id AS id, answer_json AS answer FROM plaid_held_accounts
       WHERE item_id = ? AND matched_at IS NULL AND answer_json IS NOT NULL
         AND account_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(item.itemId, JSON.stringify(listed.map((a) => a.id)))
    .all<{ id: string; answer: string }>();
  if (!results.length) return;
  const answers = results.map((r) => ({ id: r.id, ...JSON.parse(r.answer) }));
  const started = await startHeldLink(deps, item, {
    matches: Object.fromEntries(answers.map((a) => [a.id, a.match])),
    likelyAccepted: answers.flatMap((a) => a.likelyAccepted),
  });
  if (started.ok) return driveLink(deps, item.itemId);
  if (!TRY_AGAIN.has(started.error))
    await deps.db
      .prepare(
        `UPDATE plaid_held_accounts SET answer_json = NULL
         WHERE account_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(results.map((r) => r.id)))
      .run();
};
