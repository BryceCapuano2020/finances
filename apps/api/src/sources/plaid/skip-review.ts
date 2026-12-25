import { importedTwins } from "@finances/core";
import type { PlaidItem } from "./items.ts";
import type { ConfirmDeps } from "./link-confirm.ts";
import { startLink } from "./link-confirm.ts";
import {
  allEarlierAccounts,
  fetchAccounts,
  matchable,
  openEarlierAccounts,
  openWholes,
} from "./link-preview.ts";

export const startIfNothingToMatch = async (deps: ConfirmDeps, item: PlaidItem) => {
  if (item.status !== "preview") return false;
  const accounts = await fetchAccounts(deps.api, item, deps.now);
  const twins = importedTwins(
    accounts.map(matchable),
    await allEarlierAccounts(deps.db),
    await openEarlierAccounts(deps.db),
  );
  if (twins.length) return false;
  if (accounts.some((a) => a.type === "investment") && (await openWholes(deps.db)).length)
    return false;
  const matches = Object.fromEntries(accounts.map((a) => [a.id, null]));
  return (await startLink(deps, item, { matches })).ok;
};
