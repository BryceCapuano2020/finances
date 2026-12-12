import type { Category } from "../domain.ts";

const NEVER = /food|dining|restaurant|grocer|shop|coffee/i;
const BILL_NAME =
  /rent|mortgage|utilit|electric|water|internet|cable|insurance|subscription|gym|phone|streaming/i;

export const isBillCategory = (category: Category): boolean =>
  category.kind === "expense" &&
  !NEVER.test(category.name) &&
  (category.variability === "fixed" || BILL_NAME.test(category.name));

export const canBeConfirmed = (category: Category): boolean => category.kind === "expense";
