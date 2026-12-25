import { todayIso } from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { PLAID_PREFIX, toBankRow } from "./bank-rows.ts";
import { syncFlows } from "./flows.ts";
import type { PlaidItem } from "./items.ts";
import { dueRemovals } from "./kept-removals.ts";
import type { ConfirmDeps } from "./link-confirm.ts";
import { fetchAccounts } from "./link-preview.ts";
import { fetchChanges } from "./pages.ts";
import { storeRawTransactions } from "./raw.ts";
import { applyRows, applyRules } from "./sync-item.ts";
import { itemRun } from "./writes.ts";

// The item's cursor has passed these accounts' rows, so their history is read from the start.
const fullHistory = async (
  deps: ConfirmDeps,
  ledger: OverridableLedger,
  item: PlaidItem,
  accounts: Set<string>,
  session: string,
  stamp: string,
) => {
  const { upserts } = await fetchChanges(deps.api, item.accessToken, null);
  const own = upserts.filter((t) => accounts.has(`${PLAID_PREFIX}${t.account_id}`));
  await storeRawTransactions(deps.db, own, stamp);
  const target = { db: deps.db, ledger, now: () => stamp, timeZone: deps.timeZone };
  const changed = await applyRows(target, item, own.map(toBankRow), [], itemRun(item, session));
  if (changed > 0) await applyRules(target, session);
};

const investmentFlows = async (deps: ConfirmDeps, item: PlaidItem, accounts: string[]) => {
  const { results } = await deps.db
    .prepare(
      "SELECT external_id FROM accounts WHERE type = 'investment' AND id IN (SELECT value FROM json_each(?))",
    )
    .bind(JSON.stringify(accounts))
    .all<{ external_id: string }>();
  const ids = results.map((r) => r.external_id);
  if (ids.length) {
    const at = deps.now.toISOString();
    await syncFlows(deps.api, deps.db, item.accessToken, ids, todayIso(deps.now), at);
  }
};

export const finishHeld = async (
  deps: ConfirmDeps,
  ledger: OverridableLedger,
  item: PlaidItem,
  { accounts, products }: { accounts: string[]; products: string[] },
  session: string,
  stamp: string,
) => {
  await deps.db
    .prepare(
      "UPDATE plaid_held_accounts SET matched_at = ? WHERE session_id = ? AND answer_json IS NULL",
    )
    .bind(stamp, session)
    .run();
  await deps.items.linkAccounts(item.itemId, accounts);
  const due = await dueRemovals(deps.db, item.itemId, () =>
    fetchAccounts(deps.api, item, deps.now),
  );
  const target = { db: deps.db, ledger };
  if (due.length) await applyRows(target, item, [], due, itemRun(item, session));
  if (products.includes("transactions"))
    await fullHistory(deps, ledger, item, new Set(accounts), session, stamp);
  if (products.includes("investments")) await investmentFlows(deps, item, accounts);
  await deps.db.batch([
    deps.db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(item.itemId),
    deps.db.prepare("UPDATE plaid_items SET link_error = NULL WHERE item_id = ?").bind(item.itemId),
  ]);
};
