import { balanceDifference, correctBalance, type IsoDate } from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";
import type { CommandRunner } from "./write/run.ts";

export interface BalanceAsk {
  account_id: string;
  balance_cents: number;
  today: IsoDate;
}

type Reads = Pick<LedgerReads, "accounts" | "transactions">;

const ALL_ROWS = 100_000;
const TRIES = 3;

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

export const balanceSetting = (commands: CommandRunner, reads: Reads): CommandRunner => ({
  async run(command, raw, options) {
    if (command.name !== correctBalance.name) return commands.run(command, raw, options);
    for (let tried = 1; ; tried += 1) {
      const input = await correction(reads, raw as BalanceAsk);
      const outcome = await commands.run(command, input, options);
      if (outcome.ok || outcome.code !== "stale" || tried === TRIES) return outcome;
    }
  },
});
