import type { Account } from "../domain.ts";

const PREFIX = "monarch:history-";

export const isImportedTotalId = (id: string): boolean => id.startsWith(PREFIX);

/** An imported net worth total: one closed account holds past assets, another past liabilities. */
export const isImportedTotal = (account: Pick<Account, "id" | "type">): boolean =>
  isImportedTotalId(account.id) && account.type === "other";
