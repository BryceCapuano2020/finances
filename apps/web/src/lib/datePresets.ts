import { addDays, addMonths, type IsoDate, monthEnd, monthOf } from "@finances/core";

export interface DatePreset {
  name: string;
  from: IsoDate;
  to: IsoDate;
}

const QUARTER_DAYS = 90;

export const datePresets = (today: IsoDate): DatePreset[] => {
  const month = monthOf(today);
  const last = addMonths(month, -1);
  return [
    { name: "This month", from: `${month}-01`, to: monthEnd(month) },
    { name: "Last month", from: `${last}-01`, to: monthEnd(last) },
    { name: "3M", from: addDays(today, -QUARTER_DAYS), to: today },
    { name: "YTD", from: `${today.slice(0, 4)}-01-01`, to: today },
  ];
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isRealIsoDate = (text: string): boolean => {
  const match = ISO_DATE.exec(text);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};
