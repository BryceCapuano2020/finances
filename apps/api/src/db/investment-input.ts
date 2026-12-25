import {
  addDays,
  type InvestmentInput,
  type IsoDate,
  takeoverChains,
  wholesSeen,
} from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";

const BENCHMARK = "SPY";
const PRICE_LOOKBACK_DAYS = 7;

export const investmentInput = async (
  ledger: Pick<
    LedgerReads,
    | "accounts"
    | "linkedAccounts"
    | "partLinks"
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
    .filter((a) => a.balanceMissing !== "never")
    .map((a) => ({ ...a, ...read.get(a.id) }));
  const open = new Set(accounts.map((a) => a.id));
  const imported = every.some((a) => a.source === "monarch" && a.closedOn);
  const links = imported ? await ledger.partLinks() : [];
  const wholes = wholesSeen(
    links,
    every.map((a) => a.id),
  );
  const former = every.filter((a) => a.closedOn && !a.hidden && wholes.has(a.id));
  const gone = new Set(former.map((a) => a.id));
  const known = await ledger.accountBalances(every);
  const balances = known.filter((b) => open.has(b.accountId));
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
  const takeovers = imported ? takeoverChains(await ledger.linkedAccounts()) : new Map();
  const prices = await ledger.prices(BENCHMARK, addDays(from, -PRICE_LOOKBACK_DAYS), to);
  const formerBalances = known.filter((b) => gone.has(b.accountId));
  return { accounts, balances, flows, prices, takeovers, former, formerBalances };
};
