import type { CompareTo, IsoDate, PeriodKind, ReferenceLabel } from "@finances/core";
import { monthLabel } from "./dates.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const COMPARE_VALUES: CompareTo[] = ["usual", "previous", "lastYear"];

const monthShort = (iso: string): string => MONTHS[Number(iso.slice(5, 7)) - 1] ?? "";

export const compareOptions = (kind: PeriodKind): { value: CompareTo; label: string }[] => [
  { value: "usual", label: `Average ${kind}` },
  { value: "previous", label: `Previous ${kind}` },
  ...(kind === "year" ? [] : [{ value: "lastYear" as const, label: `Same ${kind} last year` }]),
];

export const parseCompareTo = (
  param: string | null,
  available: Record<CompareTo, boolean>,
): CompareTo => {
  const value = COMPARE_VALUES.find((v) => v === param);
  return value && available[value] ? value : "usual";
};

const previousName = (kind: PeriodKind, start: IsoDate): string => {
  if (kind === "day") return "Yesterday";
  if (kind === "week") return "Last week";
  return kind === "month" ? monthShort(start) : start.slice(0, 4);
};

const lastYearName = (kind: PeriodKind, start: IsoDate): string => {
  if (kind === "month") return monthLabel(start.slice(0, 7));
  return kind === "year" ? start.slice(0, 4) : "Last year";
};

export const referenceName = (to: CompareTo, label: ReferenceLabel, period: PeriodKind): string => {
  const kind = label.kind;
  if (to === "usual" || kind === "usual" || !label.period) return `Avg ${period}`;
  return to === "previous" ? previousName(kind, label.period) : lastYearName(kind, label.period);
};

export const referencePoint = (kind: "week" | "year", day: IsoDate): string =>
  kind === "week" ? (WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "") : monthShort(day);

export const versusName = (name: string): string =>
  name.replace(/^(Avg|Last|Yesterday)\b[^A-Z]*/, (lead) => lead.toLowerCase());
