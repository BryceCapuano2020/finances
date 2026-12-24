import { addDays, type InvestmentInput, type IsoDate } from "@finances/core";
import type { LedgerReads } from "./ledger-read.ts";

const BENCHMARK = "SPY";
const PRICE_LOOKBACK_DAYS = 7;

export const investmentInput = async (
  ledger: Pick<
    LedgerReads,
    "accounts" | "accountBalances" | "heldAccountIds" | "investmentFlows" | "prices"
  >,
  from: IsoDate,
  to: IsoDate,
): Promise<InvestmentInput> => {
  const accounts = (await ledger.accounts()).filter(
    (a) => a.type === "investment" && !a.closedOn && !a.hidden,
  );
  const open = new Set(accounts.map((a) => a.id));
  const balances = (await ledger.accountBalances()).filter((b) => open.has(b.accountId));
  const flows = (await ledger.investmentFlows(from, to)).filter((f) => open.has(f.accountId));
  const prices = await ledger.prices(BENCHMARK, addDays(from, -PRICE_LOOKBACK_DAYS), to);
  const heldAccountIds = (await ledger.heldAccountIds()).filter((id) => open.has(id));
  return { accounts, balances, flows, heldAccountIds, prices };
};
