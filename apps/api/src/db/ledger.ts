import {
  type Account,
  type ChangeActor,
  type TransactionPatch,
  updateTransaction,
} from "@finances/core";
import { changeLog } from "./changes/capture.ts";
import { type LedgerChanges, ledgerChanges } from "./changes/index.ts";
import { type LedgerCategoryMerge, ledgerCategoryMerge } from "./ledger-category-merge.ts";
import { type LedgerEdits, ledgerEdits } from "./ledger-edit.ts";
import { type LedgerDailyEdits, ledgerDailyEdits } from "./ledger-edit-daily.ts";
import { type LedgerPreferences, ledgerPreferences } from "./ledger-preferences.ts";
import { type LedgerReads, ledgerReads } from "./ledger-read.ts";
import { type RuleRestoreWrites, ruleRestoreWrites } from "./ledger-rule-restore.ts";
import { type LedgerWrites, ledgerWrites } from "./ledger-write.ts";
import { type CommandRunner, commandRunner } from "./write/run.ts";

export interface OverridableLedger
  extends LedgerReads,
    LedgerWrites,
    LedgerEdits,
    LedgerDailyEdits,
    LedgerCategoryMerge,
    RuleRestoreWrites,
    LedgerChanges,
    LedgerPreferences,
    CommandRunner {
  accounts(): Promise<Account[]>;
  setOverride(transactionId: string, override: TransactionPatch): Promise<boolean>;
}

export const d1Ledger = (
  db: D1Database,
  now: () => string = () => new Date().toISOString(),
  newId: () => string = () => crypto.randomUUID(),
  actor: ChangeActor = { kind: "user" },
): OverridableLedger => {
  const log = changeLog(db, actor, now);
  const commands = commandRunner(db, log, now);
  const defined = (o: TransactionPatch) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  return {
    ...ledgerReads(db),
    ...ledgerWrites(db, now, log),
    ...ledgerEdits(db, newId, log),
    ...ledgerDailyEdits(db, newId, now, log),
    ...ledgerCategoryMerge(db, log),
    ...ruleRestoreWrites(db, log),
    ...ledgerChanges(db, log),
    ...ledgerPreferences(db, log),
    ...commands,
    setOverride: async (id, override) =>
      (await commands.run(updateTransaction, { id, set: defined(override) })).ok,
  };
};
