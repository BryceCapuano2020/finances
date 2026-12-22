import type { IsoDate } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { atAnEarlierAmount } from "./candidates.ts";
import type { Due, ScheduleEntry } from "./types.ts";

const paidCentsOf = (payments: Due["payments"]) =>
  Math.abs(payments.reduce((sum, p) => sum + p.cents, 0));

export const settlement = (
  entry: ScheduleEntry,
  dueOn: IsoDate,
  payments: Due["payments"],
  paidOn: IsoDate[],
) => {
  const paid = paidCentsOf(payments);
  const amount = Math.abs(entry.amountCents);
  const earlier = paidOn.length > 0 && paidOn.every((d) => atAnEarlierAmount(entry, dueOn, d));
  const enough = entry.amountCents > 0 || entry.amountVaries || paid >= amount;
  const settles =
    payments.length > 0 && (earlier || enough || within(paid, amount, SETTLES_PERCENT));
  return { paid, amount, earlier, settles };
};
