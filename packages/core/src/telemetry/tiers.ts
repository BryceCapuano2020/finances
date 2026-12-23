import type { ActionName } from "./actions.ts";

export type Tier = "inPlace" | "dataSwap" | "roomChange";

export const TIER_LIMIT_MS: Record<Tier, number> = {
  inPlace: 100,
  dataSwap: 200,
  roomChange: 300,
};

export const ACTION_TIERS: Record<ActionName, Tier> = {
  "nav.route": "roomChange",
  "review.confirm": "inPlace",
  "review.next": "inPlace",
  "review.previous": "inPlace",
  "review.pick-category": "inPlace",
  "review.exclude": "inPlace",
  "review.create-rule": "inPlace",
  "review.undo": "dataSwap",
  "transactions.open": "inPlace",
  "transactions.search": "inPlace",
  "transactions.filter": "dataSwap",
  "transactions.set-category": "inPlace",
  "transactions.mark-reviewed": "inPlace",
  "transactions.edit-field": "inPlace",
  "budget.set-planned": "inPlace",
  "budget.change-month": "dataSwap",
  "category.open": "inPlace",
  "account.open": "inPlace",
  "bill.open": "inPlace",
  "wealth.change-range": "dataSwap",
  "rules.save": "inPlace",
  "search.open": "inPlace",
};

export const actionLimitMs = (name: ActionName): number => TIER_LIMIT_MS[ACTION_TIERS[name]];
