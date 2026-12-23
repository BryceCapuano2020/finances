import type { YearChange, YearMonth } from "@finances/core";
import { monthLabel, monthName } from "../dates.ts";
import type { MoneyFormat } from "../format.ts";

export interface YearBar {
  key: string;
  label: string;
  long: string;
  short: string;
  cents: number;
}

export interface ChangeRow {
  name: string;
  value: string;
  arrow: "up" | "down";
  chip: string;
}

export const yearBars = (money: MoneyFormat, months: YearMonth[]): YearBar[] =>
  months.map((m) => ({
    key: m.month,
    label: `${monthLabel(m.month)} ${money.formatNet(m.cents)}`,
    long: monthName(m.month).slice(0, 3),
    short: monthName(m.month).slice(0, 1),
    cents: m.cents,
  }));

export const changeRows = (money: MoneyFormat, changes: YearChange[]): ChangeRow[] =>
  changes.map((c) => ({
    name: c.name,
    value: money.formatDollars(c.cents),
    arrow: c.arrow,
    chip: money.formatDollars(c.chipCents),
  }));

export const yearFigures = (
  money: MoneyFormat,
  view: { totalCents: number; avgCents: number },
  wholeYear: boolean,
): { label: string; value: string }[] => [
  ...(wholeYear ? [] : [{ label: "Flexible spent", value: money.formatNet(view.totalCents) }]),
  { label: "Avg month", value: money.formatNet(view.avgCents) },
];
