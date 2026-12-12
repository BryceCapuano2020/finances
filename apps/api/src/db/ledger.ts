import type { Account } from "@finances/core";
import { type LedgerEdits, ledgerEdits } from "./ledger-edit.ts";
import { type LedgerDailyEdits, ledgerDailyEdits } from "./ledger-edit-daily.ts";
import { type LedgerReads, ledgerReads } from "./ledger-read.ts";
import { type LedgerWrites, ledgerWrites, type TransactionOverride } from "./ledger-write.ts";

export type { TransactionOverride };

export interface OverridableLedger
  extends LedgerReads,
    LedgerWrites,
    LedgerEdits,
    LedgerDailyEdits {
  accounts(): Promise<Account[]>;
}

export const d1Ledger = (
  db: D1Database,
  now: () => string = () => new Date().toISOString(),
  newId: () => string = () => crypto.randomUUID(),
): OverridableLedger => ({
  ...ledgerReads(db),
  ...ledgerWrites(db, now),
  ...ledgerEdits(db, newId),
  ...ledgerDailyEdits(db, newId, now),
});
