import { extraPaychecks } from "../budget/third-paycheck.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Detector, Insight } from "../domain.ts";
import { formatDollars } from "../money.ts";
import { monthLabel } from "./dates.ts";

export const paydayMonths: Detector = (snapshot) => {
  const current = monthOf(snapshot.asOf);
  const insights = new Map<string, Insight>();
  for (const month of [current, addMonths(current, 1)]) {
    for (const { entry, paydays } of extraPaychecks(snapshot, month)) {
      if (insights.has(month)) continue;
      const paycheck = entry.amountCents;
      insights.set(month, {
        key: `budget_drift:paydays:${month}`,
        kind: "budget_drift",
        severity: "info",
        label: `Paydays in ${monthLabel(month)}`,
        title: `${paydays.length} paydays in ${monthLabel(month)}`,
        detail: `The income budget reads over plan because of the calendar. Treat the third paycheck of ${formatDollars(paycheck)} as extra.`,
        figures: [
          { label: "Paydays", value: String(paydays.length) },
          { label: "Paycheck", cents: paycheck },
        ],
        subjectIds: entry.categoryId ? [entry.categoryId] : [],
      });
    }
  }
  return [...insights.values()];
};
