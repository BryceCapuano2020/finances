import {
  formatDollars,
  formatNet,
  includedFlexible,
  overviewStrip,
  periodSpentCents,
} from "@finances/core";
import { moneyOptions, presented, type View } from "./context.ts";
import { period } from "./period.ts";

export const overview: View = (context, params) => {
  const shown = period(params);
  const snapshot = presented(context);
  const options = moneyOptions(context);
  const { flexible, bills } = overviewStrip(snapshot, shown, context.today, {
    whole: !options.cents,
  });
  const spent = periodSpentCents(includedFlexible(snapshot), shown, context.today);
  return {
    spent: formatNet(spent, options),
    flexible: flexible && {
      ofLabel: flexible.ofLabel,
      leftLabel: flexible.leftLabel,
      daysLabel: flexible.daysLabel,
      usedFraction: flexible.usedFraction,
      over: flexible.over,
    },
    bills: bills && {
      left: formatDollars(bills.leftCents, options),
      nextLabel: bills.nextLabel,
    },
  };
};
