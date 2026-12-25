import type { YearChange, YearMonth } from "@finances/core";
import { yearBars as bars, changeRows as changes } from "@finances/views/overview/year";
import { shownFormat } from "./format.ts";

export const yearBars = (months: YearMonth[], dataFrom?: string) =>
  bars(shownFormat(), months, dataFrom);
export const changeRows = (list: YearChange[]) => changes(shownFormat(), list);
