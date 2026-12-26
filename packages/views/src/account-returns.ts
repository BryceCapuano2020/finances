import {
  type Account,
  accountCheckAt,
  type accountHoldings,
  changeOf,
  formatPercent,
  type IsoDate,
  returnParts,
  returnSectionShown,
  shownRangeEnd,
  shownRangeStart,
  shownReturn,
  staleAccounts,
} from "@finances/core";
import type { Sources } from "./account-sources.ts";
import type { MoneyFormat } from "./format.ts";
import {
  INVESTMENT_RANGES,
  type InvestmentRange,
  investmentFrom,
  percentLabel,
  rangeLabel,
} from "./investments.ts";

const figure = (label: string, value: string, arrow: "up" | "down" | null = null) => ({
  label,
  value,
  arrow,
});

const changed = (money: MoneyFormat, label: string, cents: number | null) => {
  if (cents === null) return figure(label, "-");
  const { arrow, size } = changeOf(cents, money);
  return figure(label, money.formatDollars(size), arrow);
};

const paidInFigure = (money: MoneyFormat, cents: number | null) => {
  if (cents !== null && cents < 0)
    return figure("Net withdrawn", money.formatDollars(Math.abs(cents)));
  return figure("Net contributions", cents === null ? "-" : money.formatSigned(cents));
};

type Holding = ReturnType<typeof accountHoldings>[number];

/** What a holding row shows at once, and what opens behind it. */
export const holdingDetail = (money: MoneyFormat, h: Holding) => {
  const portion = figure("Portion", h.sharePercent === null ? "-" : `${h.sharePercent}%`);
  if (h.symbol === null) return { chip: null, figures: [portion] };
  const gain = h.gainCents === null ? null : changeOf(h.gainCents, money);
  const cost =
    gain && h.costBasisCents !== null
      ? [figure("Cost", money.formatDollars(h.costBasisCents))]
      : [];
  return {
    chip: gain ? figure("Gain", money.formatDollars(gain.size), gain.arrow) : figure("Gain", "-"),
    figures: [
      figure("Shares", h.quantity ?? "-"),
      ...cost,
      ...(gain && h.gainRatio
        ? [figure("Gain", formatPercent(Math.abs(h.gainRatio)), gain.arrow)]
        : []),
      portion,
    ],
  };
};

export const accountReturns = (
  money: MoneyFormat,
  account: Account,
  today: IsoDate,
  range: InvestmentRange,
  feed: Sources,
) => {
  const data = feed.returns(investmentFrom(range, today, feed.netWorth?.[0]?.date), range);
  const ranges = INVESTMENT_RANGES.map((value) => ({ value, selected: value === range }));
  if (!data && range !== INVESTMENT_RANGES[0])
    return {
      dates: null,
      ranges,
      figures: [
        changed(money, "Value change", null),
        changed(money, "Market change", null),
        paidInFigure(money, null),
        figure("Return", "-"),
      ],
    };
  const own = data?.ownAccounts?.find((a) => a.accountId === account.id);
  if (!data || !own || !returnSectionShown(own)) return null;
  const stale = staleAccounts([account], today, (a) => accountCheckAt(a, feed.banks));
  const row = shownReturn(own, new Set(stale.map((a) => a.id)));
  const parts = returnParts(row, { whole: money.whole });
  const dates = rangeLabel(
    shownRangeStart(row.startDate, data.from),
    shownRangeEnd(row.asOf, today),
    today,
  );
  return {
    dates: dates || null,
    ranges,
    figures: [
      changed(money, "Value change", parts.valueChangeCents),
      changed(money, "Market change", parts.marketChangeCents),
      paidInFigure(money, parts.netContributionsCents),
      figure("Return", percentLabel(row.twr?.total)),
    ],
  };
};
