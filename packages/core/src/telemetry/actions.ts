export const ACTIONS = [
  "nav.route",
  "review.confirm",
  "review.next",
  "review.previous",
  "review.pick-category",
  "review.exclude",
  "review.create-rule",
  "review.undo",
  "transactions.open",
  "transactions.search",
  "transactions.filter",
  "transactions.set-category",
  "transactions.mark-reviewed",
  "transactions.edit-field",
  "budget.set-planned",
  "budget.change-month",
  "category.open",
  "account.open",
  "bill.open",
  "wealth.change-range",
  "rules.save",
  "search.open",
] as const;

export type ActionName = (typeof ACTIONS)[number];

export const isActionName = (value: string): value is ActionName =>
  (ACTIONS as readonly string[]).includes(value);
