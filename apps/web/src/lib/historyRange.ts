import { addMonths, type IsoDate, monthOf } from "@finances/core";

const MONTHS_BACK = 12;

export const historyStart = (today: IsoDate): IsoDate =>
  `${addMonths(monthOf(today), -MONTHS_BACK)}-01`;
