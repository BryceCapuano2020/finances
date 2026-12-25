import { type Account, addDays, type InvestmentInput, type IsoDate } from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";

const BENCHMARK = "SPY";
const PRICE_LOOKBACK_DAYS = 7;

const matchedOn = (accounts: Account[]) =>
  Object.fromEntries(
    accounts.flatMap((a) =>
      a.source === "monarch" && a.closedOn && a.replacedById ? [[a.replacedById, a.closedOn]] : [],
    ),
  );

export const investmentInput = async (
  ledger: Pick<
    LedgerReads,
    | "accounts"
    | "linkedAccounts"
    | "accountBalances"
    | "depositsRead"
    | "investmentFlows"
    | "prices"
  >,
  from: IsoDate,
  to: IsoDate,
): Promise<InvestmentInput> => {
  const read = await ledger.depositsRead();
  const every = await ledger.accounts();
  const accounts = every
    .filter((a) => a.type === "investment" && !a.closedOn && !a.hidden)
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
  const imported = every.some((a) => a.source === "monarch" && a.closedOn);
  const matched = imported ? matchedOn(await ledger.linkedAccounts()) : {};
  const prices = await ledger.prices(BENCHMARK, addDays(from, -PRICE_LOOKBACK_DAYS), to);
  return { accounts, balances, flows, prices, matched };
};
