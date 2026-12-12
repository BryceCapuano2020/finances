import type { DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { carriedTotal } from "./carry.ts";
import { chainReturn, type Return } from "./chain.ts";

export const timeWeightedReturn = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): Return => chainReturn((date) => carriedTotal(balances, date), flows, from, to);
