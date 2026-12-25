import {
  balanceDifference,
  CORRECTION_CATEGORY,
  CORRECTION_NAME,
  correctBalance,
  type IsoDate,
} from "@finances/core";
import { changeBatch } from "./changes/read.ts";
import type { LedgerReads } from "./ledger-read.ts";
import { answered } from "./once.ts";
import type { CommandRunner } from "./write/run.ts";

export interface BalanceAsk {
  account_id: string;
  balance_cents: number;
  today: IsoDate;
  once?: string | undefined;
}

type Reads = Pick<LedgerReads, "accounts" | "transactions">;

const ALL_ROWS = 100_000;
const TRIES = 3;

const KEPT_CATEGORY = `INSERT INTO categories
    (id, name, grp, kind, variability, rollover, emoji, disabled, kind_from_user)
  VALUES (?, ?, 'Transfers', 'transfer', NULL, 0, '', 0, 0)
  ON CONFLICT(id) DO UPDATE SET kind = 'transfer', kind_from_user = 0 WHERE kind <> 'transfer'`;

const correction = async (reads: Reads, { account_id, balance_cents, today }: BalanceAsk) => {
  const prefix = `${account_id}-set-`;
  const rows = await reads.transactions({ accountId: account_id, limit: ALL_ROWS });
  const last = Math.max(
    0,
    ...rows.filter((t) => t.id.startsWith(prefix)).map((t) => Number(t.id.slice(prefix.length))),
  );
  const account = (await reads.accounts()).find((a) => a.id === account_id);
  return {
    id: `${prefix}${last + 1}`,
    account_id,
    difference_cents: account ? balanceDifference(account, balance_cents) : 0,
    today,
  };
};

export const balanceSetting = (
  commands: CommandRunner,
  reads: Reads,
  db: D1Database,
): CommandRunner => ({
  async run(command, raw, options) {
    if (command.name !== correctBalance.name) return commands.run(command, raw, options);
    const ask = raw as BalanceAsk;
    for (let tried = 1; ; tried += 1) {
      const first = ask.once ? await changeBatch(db, ask.once) : null;
      const input = await correction(reads, ask);
      if (first && (first.undoneBy || !input.difference_cents)) return answered(first.id);
      const changeId = first ? undefined : ask.once;
      const writes = input.difference_cents !== 0 && !options?.dryRun;
      if (writes && (await commands.run(command, input, { ...options, dryRun: true })).ok)
        await db.prepare(KEPT_CATEGORY).bind(CORRECTION_CATEGORY, CORRECTION_NAME).run();
      const outcome = await commands.run(command, input, {
        ...options,
        ...(changeId ? { changeId } : {}),
      });
      if (outcome.ok || outcome.code !== "stale" || tried === TRIES) return outcome;
    }
  },
});
