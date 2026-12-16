import type { YearChange, YearMonth } from "@finances/core";
import type { BarDatum } from "../charts/MonthBars.tsx";
import { monthLabel, monthName } from "./dates.ts";
import { formatDollars, formatNet } from "./format.ts";

export interface ChangeRow {
  name: string;
  value: string;
  arrow: "up" | "down";
  chip: string;
}

export const yearBars = (months: YearMonth[]): BarDatum[] =>
  months.map((m) => ({
    key: m.month,
    label: `${monthLabel(m.month)} ${formatNet(m.cents)}`,
    long: monthName(m.month).slice(0, 3),
    short: monthName(m.month).slice(0, 1),
    cents: m.cents,
  }));

export const changeRows = (changes: YearChange[]): ChangeRow[] =>
  changes.map((c) => ({
    name: c.name,
    value: formatDollars(c.cents),
    arrow: c.arrow,
    chip: formatDollars(c.chipCents),
  }));
