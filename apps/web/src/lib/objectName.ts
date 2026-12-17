import type { ObjectTarget } from "./hashRoute.ts";
import { displayName, type Transaction } from "./merchant.ts";
import { merchantTransactions } from "./objectData.ts";

export const objectName = (
  object: ObjectTarget | null,
  data: {
    categories: { id: string; name: string }[];
    transactions: Transaction[];
    accounts: { id: string; institution?: string }[];
  },
): string | undefined => {
  if (!object) return undefined;
  if (object.kind === "category")
    return data.categories.find((c) => c.id === object.id)?.name ?? "Category not found";
  const latest = merchantTransactions(data.transactions, object.id).sort((a, b) =>
    b.date.localeCompare(a.date),
  )[0];
  return latest ? displayName(latest, data.accounts) : object.id;
};
