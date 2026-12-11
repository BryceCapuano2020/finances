const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const toMs = (iso: string): number => {
  const [y = 0, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso: string, n: number): string => fromMs(toMs(iso) + n * DAY);
export const daysBetween = (from: string, to: string): number =>
  Math.round((toMs(to) - toMs(from)) / DAY);
export const monthOf = (iso: string): string => iso.slice(0, 7);
export const weekday = (iso: string): number => new Date(toMs(iso)).getUTCDay();
export const daysInMonth = (month: string): number => {
  const [y = 0, m = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const addMonths = (iso: string, n: number): string => {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  const index = y * 12 + (m - 1) + n;
  const month = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  return `${month}-${String(Math.min(d, daysInMonth(month))).padStart(2, "0")}`;
};
export const shiftMonth = (month: string, n: number): string =>
  monthOf(addMonths(`${month}-01`, n));

export const shortDate = (iso: string): string => {
  const [, m = 1, d = 1] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
};
export const monthLabel = (month: string): string => {
  const [y = 0, m = 1] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
export const longDay = (iso: string): string => {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return `${names[weekday(iso)]}, ${shortDate(iso)}`;
};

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
