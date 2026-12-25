import { addDays, type InvestmentInput, type IsoDate } from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";

const BENCHMARK = "SPY";
const PRICE_LOOKBACK_DAYS = 7;

export const investmentInput = async (
  ledger: Pick<
    LedgerReads,
    "accounts" | "accountBalances" | "depositsRead" | "investmentFlows" | "prices"
  >,
  from: IsoDate,
  to: IsoDate,
): Promise<InvestmentInput> => {
  const read = await ledger.depositsRead();
  const accounts = (await ledger.accounts())
    .filter((a) => a.type === "investment" && !a.closedOn && !a.hidden)
    .filter((a) => a.balanceMissing !== "never")
    .map((a) => ({ ...a, ...read.get(a.id) }));
  const open = new Set(accounts.map((a) => a.id));
  const balances = (await ledger.accountBalances()).filter((b) => open.has(b.accountId));
  // A range can start between two balances, so flows are read from the day of the older one.
  const [flowsFrom = from] = [...open]
    .flatMap((id) => {
      const before = balances.filter((b) => b.accountId === id && b.date <= from);
      return before.length
        ? [
            before
              .map((b) => b.date)
              .sort()
              .at(-1) as IsoDate,
          ]
        : [];
    })
    .sort();
  const flows = (await ledger.investmentFlows(flowsFrom, to)).filter((f) => open.has(f.accountId));
  const prices = await ledger.prices(BENCHMARK, addDays(from, -PRICE_LOOKBACK_DAYS), to);
  return { accounts, balances, flows, prices };
};
