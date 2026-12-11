import type { Account, LedgerStore } from "@finances/core";
import { type LedgerReads, ledgerReads } from "./ledger-read.ts";
import { type LedgerWrites, ledgerWrites, type TransactionOverride } from "./ledger-write.ts";

export type { TransactionOverride };

export interface OverridableLedger extends LedgerStore, LedgerReads, LedgerWrites {
  accounts(): Promise<Account[]>;
}

export const d1Ledger = (
  db: D1Database,
  now: () => string = () => new Date().toISOString(),
): OverridableLedger => ({ ...ledgerReads(db), ...ledgerWrites(db, now) });
