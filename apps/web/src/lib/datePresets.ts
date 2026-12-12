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
