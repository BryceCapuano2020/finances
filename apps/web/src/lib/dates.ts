import { daysBetween } from "@finances/core";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const parts = (iso: string): [number, number, number] => {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return [y, m, d];
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

export const localDay = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

export const weekday = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

export const mondayRow = (iso: string): number => (weekday(iso) + 6) % 7;

export const shortDate = (iso: string): string => {
  const [, m, d] = parts(iso);
  return `${MONTHS[m - 1]} ${d}`;
};

const monthNames = new Map<string, string>();

// Intl is slow, and one screen asks for the same few months many times.
export const monthName = (month: string): string => {
  const known = monthNames.get(month);
  if (known !== undefined) return known;
  const name = new Date(`${month}-01T12:00:00Z`).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
  monthNames.set(month, name);
  return name;
};

export const monthLabel = (month: string): string => {
  const [y, m] = parts(month);
  return `${MONTHS[m - 1]} ${y}`;
};

/** A short date that names its year once it is not this one. */
export const sinceDate = (iso: string, today: string): string =>
  iso.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${shortDate(iso)}, ${iso.slice(0, 4)}`;

export const longDay = (iso: string): string => `${WEEKDAYS[weekday(iso)]}, ${shortDate(iso)}`;

export const dateInputLabel = (iso: string): string => `${shortDate(iso)}, ${iso.slice(0, 4)}`;

export const fullDate = (iso: string): string => `${longDay(iso)}, ${iso.slice(0, 4)}`;

const plural = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;

export const inDaysLabel = (date: string, today: string): string => {
  const n = daysBetween(today, date);
  if (n === 0) return "today";
  return n > 0 ? `in ${plural(n)}` : `${plural(-n)} ago`;
};

export const agoLabel = (iso: string, nowMs: number): string => {
  const minutes = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
};
