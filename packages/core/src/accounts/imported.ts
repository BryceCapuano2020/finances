import type { Account } from "../domain.ts";

const PREFIX = "monarch:history-";

/** An imported net worth total: one closed account holds past assets, another past liabilities. */
export const isImportedTotal = (account: Pick<Account, "id" | "type">): boolean =>
  account.id.startsWith(PREFIX) && account.type === "other";
