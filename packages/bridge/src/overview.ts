import {
  formatDollars,
  formatNet,
  includedFlexible,
  overviewStrip,
  type Period,
  periodSpentCents,
  type Snapshot,
} from "@finances/core";

export const overview = (snapshot: Snapshot, period: Period, today: string) => {
  const { flexible, bills } = overviewStrip(snapshot, period, today);
  return {
    spent: formatNet(periodSpentCents(includedFlexible(snapshot), period, today)),
    flexible: flexible && {
      ofLabel: flexible.ofLabel,
      leftLabel: flexible.leftLabel,
      daysLabel: flexible.daysLabel,
      usedFraction: flexible.usedFraction,
      over: flexible.over,
    },
    bills: bills && { left: formatDollars(bills.leftCents), nextLabel: bills.nextLabel },
  };
};
