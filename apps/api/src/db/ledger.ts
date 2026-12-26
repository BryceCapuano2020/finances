import {
  type Account,
  type AgentCall,
  type ChangeActor,
  closeAccount,
  closingWhenCovered,
  keepByStatement,
  type ReplaceAccount,
  replaceAccount,
  type TransactionPatch,
  updateTransaction,
  updateTransactions,
} from "@finances/core";
import { feedEnded } from "./account-feed.ts";
import { namingAccounts } from "./account-refs.ts";
import { changeLog } from "./changes/capture.ts";
import { type LedgerChanges, ledgerChanges } from "./changes/index.ts";
import { balanceSetting } from "./correction.ts";
import { firstBalances } from "./first-balances.ts";
import { type LedgerCategoryMerge, ledgerCategoryMerge } from "./ledger-category-merge.ts";
import { type LedgerDuplicates, ledgerDuplicates } from "./ledger-duplicates.ts";
import { type LedgerEdits, ledgerEdits } from "./ledger-edit.ts";
import { type LedgerDailyEdits, ledgerDailyEdits } from "./ledger-edit-daily.ts";
import { type LedgerImport, ledgerImport } from "./ledger-import.ts";
import { type LedgerLinks, ledgerLinks } from "./ledger-links.ts";
import { type LedgerPreferences, ledgerPreferences } from "./ledger-preferences.ts";
import { type LedgerReads, ledgerReads } from "./ledger-read.ts";
import { type LedgerRulesApply, ledgerRulesApply } from "./ledger-rules-apply.ts";
import { type ScheduleReads, scheduleReads } from "./ledger-schedule.ts";
import { type LedgerWrites, ledgerWrites } from "./ledger-write.ts";
import { addingOnce } from "./once.ts";
import { scheduleAdds } from "./schedule-adds.ts";
import { carriedSchedule } from "./schedule-carry.ts";
import { firstSchedule } from "./schedule-first-read.ts";
import { openMonthOf } from "./write/budget.ts";
import { type ChunkRunner, chunkRunner } from "./write/chunks.ts";
import { type SyncRecategorize, syncRecategorize } from "./write/recategorize.ts";
import {
  type CommandOutcome,
  type CommandRunner,
  commandRunner,
  type RunOptions,
} from "./write/run.ts";
import { type ScheduleWrites, scheduleWrites } from "./write/schedule-refresh.ts";

export interface OverridableLedger
  extends LedgerReads,
    LedgerWrites,
    LedgerEdits,
    LedgerDailyEdits,
    LedgerDuplicates,
    LedgerLinks,
    LedgerCategoryMerge,
    LedgerRulesApply,
    LedgerChanges,
    LedgerPreferences,
    LedgerImport,
    CommandRunner,
    ChunkRunner,
    ScheduleReads,
    ScheduleWrites,
    SyncRecategorize {
  accounts(): Promise<Account[]>;
  setOverride(transactionId: string, override: TransactionPatch): Promise<boolean>;
  setOverrides(
    ids: string[],
    override: TransactionPatch,
    options?: Pick<RunOptions, "dryRun">,
  ): Promise<CommandOutcome>;
  keepByStatement(accountId: string): Promise<CommandOutcome>;
  closeAccount(accountId: string, on: string): Promise<CommandOutcome>;
  replaceAccount(replaced: ReplaceAccount): Promise<CommandOutcome>;
  feedEnded(accountId: string): Promise<boolean>;
  callClaimed(): string | null;
}

const defined = (o: TransactionPatch) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export const d1Ledger = (
  db: D1Database,
  now: () => string = () => new Date().toISOString(),
  newId: () => string = () => crypto.randomUUID(),
  actor: ChangeActor = { kind: "user" },
  call?: AgentCall,
  timeZone?: string,
): OverridableLedger => {
  const log = changeLog(db, actor, now, call);
  const openMonth = openMonthOf(now, timeZone);
  const commands = commandRunner(db, log, now, openMonth);
  const reads = ledgerReads(db);
  const schedule = scheduleReads(db);
  return {
    ...reads,
    ...ledgerWrites(db, now, log),
    ...ledgerEdits(db, newId, log, openMonth, commands.run),
    ...ledgerDailyEdits(db, newId, now, log),
    ...ledgerDuplicates(db),
    ...ledgerLinks(db, (ids) => reads.waitingCopiesOf(ids)),
    ...ledgerCategoryMerge(db, log),
    ...ledgerRulesApply(reads, commands),
    ...ledgerChanges(
      db,
      log,
      actor.kind === "agent" ? (actor.connectionId ?? null) : null,
      now,
      openMonth,
    ),
    ...ledgerPreferences(db, log),
    ...ledgerImport(db),
    ...commands,
    ...scheduleAdds(
      addingOnce(balanceSetting(commands, reads, db), db),
      reads,
      schedule.scheduleEntries,
    ),
    ...schedule,
    scheduleEntries: async () => {
      const entries = await carriedSchedule(db, now, reads, schedule.scheduleEntries);
      return firstSchedule(db, now, reads, entries, schedule.scheduleEntries);
    },
    ...scheduleWrites(db, now),
    ...chunkRunner(commands),
    ...syncRecategorize(db, commands),
    setOverride: async (id, override) =>
      (await commands.run(updateTransaction, { id, set: defined(override) })).ok,
    setOverrides: (ids, override, options) =>
      commands.run(updateTransactions, { ids, set: defined(override) }, options),
    feedEnded: (accountId) => feedEnded(db, accountId),
    callClaimed: () => log.claimedBatch(),
    closeAccount: (accountId, on) => commands.run(closeAccount, { account: accountId, on }),
    replaceAccount: async (replaced) => {
      const since = await firstBalances(db, replaced.parts);
      const named = await namingAccounts(db, [replaced.account]);
      const input = closingWhenCovered(await reads.accounts(), { ...replaced, ...named, since });
      return commands.run(replaceAccount, input);
    },
    keepByStatement: async (accountId) =>
      commands.run(keepByStatement, {
        account: accountId,
        feed_ended: await feedEnded(db, accountId),
      }),
  };
};
