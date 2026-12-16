import { nothingToMatch } from "@finances/core";
import type { PlaidItem } from "./items.ts";
import type { ConfirmDeps } from "./link-confirm.ts";
import { startLink } from "./link-confirm.ts";
import { allMonarchAccounts, fetchAccounts, matchable } from "./link-preview.ts";

export const startIfNothingToMatch = async (deps: ConfirmDeps, item: PlaidItem) => {
  if (item.status !== "preview") return false;
  const accounts = await fetchAccounts(deps.api, item, deps.now);
  if (!nothingToMatch(accounts.map(matchable), await allMonarchAccounts(deps.db))) return false;
  const matches = Object.fromEntries(accounts.map((a) => [a.id, null]));
  return (await startLink(deps, item, { matches })).ok;
};
