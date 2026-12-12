import type { CompareMode, IsoDate, ReferenceLabel } from "@finances/core";
import { monthLabel, shortDate, weekday } from "./dates.ts";

export const COMPARE_OPTIONS: { value: CompareMode; label: string }[] = [
  { value: "usual", label: "Month vs average" },
  { value: "week", label: "Week vs last week" },
  { value: "month", label: "Month vs last month" },
  { value: "monthLastYear", label: "Month vs same month last year" },
  { value: "year", label: "Year vs last year" },
];

const MODES = new Set<string>(COMPARE_OPTIONS.map((o) => o.value));

export const COMPARE_STORAGE_KEY = "finances:compare";

const usable = (
  value: string | null,
  available: Partial<Record<CompareMode, boolean>>,
): value is CompareMode =>
  value !== null && MODES.has(value) && available[value as CompareMode] !== false;

export const parseCompare = (
  param: string | null,
  stored: string | null,
  available: Partial<Record<CompareMode, boolean>> = {},
): CompareMode => {
  if (usable(param, available)) return param;
  if (usable(stored, available)) return stored;
  return "usual";
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthShort = (iso: string): string => MONTHS[Number(iso.slice(5, 7)) - 1] ?? "";

export const referenceName = (mode: CompareMode, label: ReferenceLabel): string => {
  const period = label.period ?? "";
  if (mode === "usual") return "Usual";
  if (mode === "week") return "Last week";
  if (mode === "month") return monthShort(`${period}-01`);
  if (mode === "monthLastYear") return monthLabel(period);
  return period;
};

export const referencePoint = (mode: CompareMode, day: IsoDate): string => {
  if (mode === "week") return WEEKDAYS[weekday(day)] ?? "";
  if (mode === "year") return monthShort(day);
  return shortDate(day);
};
