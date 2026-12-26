import {
  cadenceName,
  daysBetween,
  type IsoDate,
  type ProposedEdit,
  type ScheduleEntry,
  type ScheduleRow,
} from "@finances/core";
import { dateInputLabel, shortDate, sinceDate } from "./dates.ts";
import type { MoneyFormat } from "./format.ts";

export const PER_YEAR = "Per year";

const YEAR_SHOWS_AFTER = 330;

const dueDate = (date: IsoDate, today: IsoDate): string =>
  Math.abs(daysBetween(today, date)) > YEAR_SHOWS_AFTER ? dateInputLabel(date) : shortDate(date);

export const dateText = ({ entry, status, nextDue }: ScheduleRow, today: IsoDate): string => {
  if (status === "ended" && entry.endsOn) return sinceDate(entry.endsOn, today);
  return nextDue ? dueDate(nextDue, today) : "";
};

export const endedText = (name: string, { anchor }: ScheduleEntry, today: IsoDate): string =>
  anchor > today ? `${name} ends ${dueDate(anchor, today)}` : `Ended ${name}`;

export const amountText = (money: Pick<MoneyFormat, "formatNet">, { entry }: ScheduleRow): string =>
  `${entry.amountVaries ? "about " : ""}${money.formatNet(-entry.amountCents)}`;

export const problemText = ({ entry, problem }: ScheduleRow, today: IsoDate): string | null => {
  if (!problem) return null;
  const word = entry.kind === "paycheck" ? "deposit" : "charge";
  const date = sinceDate(problem.date, today);
  return problem.type === "once" ? `One ${word}, ${date}` : `No ${word} since ${date}`;
};

const rhythmText = (
  money: Pick<MoneyFormat, "formatDollars">,
  { entry, range }: ScheduleRow,
): string => {
  const name = cadenceName(entry.cadence) ?? "How often?";
  if (range) {
    const low = money.formatDollars(range.lowCents);
    return `${name}, ${low} to ${money.formatDollars(range.highCents)}`;
  }
  return entry.amountVaries ? `${name}, amount varies` : name;
};

export const cadenceText = (
  money: Pick<MoneyFormat, "formatDollars">,
  row: ScheduleRow,
  today: IsoDate,
): string => {
  const { endsOn } = row.entry;
  const rhythm = rhythmText(money, row);
  return endsOn && row.status !== "ended" ? `${rhythm}, ends ${sinceDate(endsOn, today)}` : rhythm;
};

export const editText = (
  money: Pick<MoneyFormat, "formatDollars">,
  edit: ProposedEdit,
  today: IsoDate,
): string => {
  if (edit.reason === "amount") {
    const price = money.formatDollars(Math.abs(edit.amountCents));
    return `New price ${price} since ${sinceDate(edit.since, today)}`;
  }
  if (edit.reason === "ended") return `Ended after ${sinceDate(edit.endsOn, today)}`;
  return `Now billed as ${edit.payee}`;
};
