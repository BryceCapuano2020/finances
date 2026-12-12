import type { DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { carriedTotal } from "./carry.ts";
import { chainReturn, type FlowSeen, type Return } from "./chain.ts";

const seenByBalance =
  (balances: DatedBalance[]): FlowSeen =>
  (flow, date) =>
    balances.some((b) => b.accountId === flow.accountId && b.date >= flow.date && b.date <= date);

export const timeWeightedReturn = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): Return =>
  chainReturn((date) => carriedTotal(balances, date), flows, from, to, seenByBalance(balances));
