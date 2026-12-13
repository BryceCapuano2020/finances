import type { Category } from "../domain.ts";

const category = (
  id: string,
  name: string,
  group: string,
  kind: Category["kind"],
  variability: Category["variability"],
  rollover = false,
): Category => ({ id, name, group, kind, variability, rollover, emoji: "", disabled: false });

export const demoCategories = (): Category[] => [
  category("paycheck", "Paychecks", "Income", "income", null),
  category("rent", "Rent", "Housing", "expense", "fixed"),
  category("utilities", "Gas & electric", "Housing", "expense", "fixed"),
  category("internet", "Internet", "Housing", "expense", "fixed"),
  category("gym", "Gym", "Health", "expense", "fixed"),
  category("streaming", "Streaming", "Entertainment", "expense", "fixed"),
  category("groceries", "Groceries", "Food", "expense", "flexible", true),
  category("restaurants", "Restaurants", "Food", "expense", "flexible"),
  category("coffee", "Coffee shops", "Food", "expense", "flexible"),
  category("shopping", "Shopping", "Lifestyle", "expense", "flexible"),
  category("transit", "Public transit", "Transport", "expense", "flexible"),
  category("pets", "Pets", "Lifestyle", "expense", "flexible"),
  category("insurance", "Insurance", "Transport", "expense", "non_monthly"),
  category("travel", "Travel", "Lifestyle", "expense", "non_monthly"),
  category("transfer", "Transfer", "Transfers", "transfer", null),
  category("security-deposit", "Security deposit", "Transfers", "transfer", null),
];
