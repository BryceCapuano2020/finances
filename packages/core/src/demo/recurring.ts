import type { RecurringStream } from "../domain.ts";

export const demoRecurring = (): RecurringStream[] =>
  [
    ["rent", "Maple Property Mgmt", "monthly", 200_000, "2031-01-01"],
    ["gym", "Ironworks Gym", "monthly", 12_995, "2030-12-15"],
    ["internet", "Fastlane Internet", "monthly", 5_500, "2030-12-19"],
    ["streaming", "StreamBox", "monthly", 1_599, "2030-12-22"],
    ["insurance", "Shield Insurance", "quarterly", 45_000, "2030-12-20"],
  ].map(([categoryId, merchant, cadence, amountCents, nextDate]) => ({
    id: `r-${categoryId}`,
    merchant: String(merchant),
    cadence: cadence as RecurringStream["cadence"],
    amountCents: -Number(amountCents),
    accountId: null,
    categoryId: String(categoryId),
    lastDate: categoryId === "gym" ? "2030-12-03" : null,
    nextDate: categoryId === "gym" ? "2031-01-03" : String(nextDate),
  }));
