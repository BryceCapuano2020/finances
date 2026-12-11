import type { Category } from "../domain.ts";

export const isTransfer = (category: Category | undefined): boolean =>
  category?.kind === "transfer";

export const isExpense = (category: Category | undefined): boolean => category?.kind === "expense";
