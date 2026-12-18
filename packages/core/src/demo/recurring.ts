import type { RecurringStream } from "../domain.ts";

export const demoRecurring = (): RecurringStream[] =>
  [
    ["rent", "Maple Property Mgmt", "monthly", 200_000, "2027-01-01"],
    ["gym", "Ironworks Gym", "monthly", 12_995, "2026-12-15"],
    ["internet", "Fastlane Internet", "monthly", 5_500, "2026-12-08"],
    ["streaming", "StreamBox", "monthly", 1_599, "2026-12-22"],
    ["insurance", "Shield Insurance", "quarterly", 45_000, "2026-12-20"],
  ].map(([categoryId, merchant, cadence, amountCents, nextDate]) => ({
    id: `r-${categoryId}`,
    merchant: String(merchant),
    cadence: cadence as RecurringStream["cadence"],
    amountCents: -Number(amountCents),
    accountId: null,
    categoryId: String(categoryId),
    lastDate: categoryId === "gym" ? "2026-12-03" : null,
    nextDate: categoryId === "gym" ? "2027-01-03" : String(nextDate),
  }));
