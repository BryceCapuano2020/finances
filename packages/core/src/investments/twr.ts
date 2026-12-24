import type { DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { upperBound } from "../networth/bisect.ts";
import { carriedTotals } from "./carry.ts";
import { chainReturn, type Return, type SeenOn } from "./chain.ts";

// A flow shows in its account's first balance on or after its day.
const seenByBalance = (balances: DatedBalance[]): SeenOn => {
  const days = new Map<string, IsoDate[]>();
  for (const b of balances) {
    const own = days.get(b.accountId);
    if (own) own.push(b.date);
    else days.set(b.accountId, [b.date]);
  }
  for (const own of days.values()) own.sort();
  return (flow) => {
    const own = days.get(flow.accountId) ?? [];
    const after = upperBound(own, flow.date, (d) => d);
    return own[after - 1] === flow.date ? flow.date : own[after];
  };
};

export const timeWeightedReturn = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): Return => chainReturn(carriedTotals(balances), flows, from, to, seenByBalance(balances));
