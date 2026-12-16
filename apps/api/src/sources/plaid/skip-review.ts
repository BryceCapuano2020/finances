import { nothingToMatch } from "@finances/core";
import type { PlaidItem } from "./items.ts";
import type { ConfirmDeps } from "./link-confirm.ts";
import { startLink } from "./link-confirm.ts";
import { allMonarchAccounts, fetchItem, matchable } from "./link-preview.ts";

export const startIfNothingToMatch = async (deps: ConfirmDeps, item: PlaidItem) => {
  if (item.status !== "preview") return false;
  const fetched = await fetchItem(deps.api, item, deps.now);
  if (!fetched.historyReady) return false;
  if (!nothingToMatch(fetched.accounts.map(matchable), await allMonarchAccounts(deps.db)))
    return false;
  const matches = Object.fromEntries(fetched.accounts.map((a) => [a.id, null]));
  return (await startLink(deps, item, { matches })).ok;
};
