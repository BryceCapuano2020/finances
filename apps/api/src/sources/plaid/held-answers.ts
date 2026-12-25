import type { PlaidItem, PlaidItems } from "./items.ts";
import { type ConfirmDeps, startHeldLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";
import { openEarlierAccounts } from "./link-preview.ts";

interface Answer {
  match: string | null;
  likelyAccepted: string[];
}

const answered = async (db: D1Database, itemId: string, listed: { id: string }[]) =>
  (
    await db
      .prepare(
        `SELECT account_id AS id, answer_json AS answer FROM plaid_held_accounts
         WHERE item_id = ? AND matched_at IS NULL AND answer_json IS NOT NULL
           AND account_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(itemId, JSON.stringify(listed.map((a) => a.id)))
      .all<{ id: string; answer: string }>()
  ).results.map((r) => ({ id: r.id, ...(JSON.parse(r.answer) as Answer) }));

const askAgain = (db: D1Database, accounts: string[]) =>
  db
    .prepare(
      `UPDATE plaid_held_accounts SET answer_json = NULL
       WHERE account_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(accounts))
    .run();

export const carryOutAnswers = async (
  deps: ConfirmDeps & { items: PlaidItems },
  item: PlaidItem,
  listed: { id: string }[],
) => {
  const answers = await answered(deps.db, item.itemId, listed);
  if (!answers.length) return;
  const open = new Set((await openEarlierAccounts(deps.db)).map((a) => a.id));
  const closed = answers.filter((a) => a.match !== null && !open.has(a.match));
  if (closed.length)
    await askAgain(
      deps.db,
      closed.map((a) => a.id),
    );
  const ready = answers.filter((a) => !closed.includes(a));
  if (!ready.length) return;
  const started = await startHeldLink(deps, item, {
    matches: Object.fromEntries(ready.map((a) => [a.id, a.match])),
    likelyAccepted: ready.flatMap((a) => a.likelyAccepted),
  });
  if (!started.ok) return;
  await driveLink(deps, item.itemId);
  await deps.items.requestSync(item.itemId, deps.now.toISOString());
};
