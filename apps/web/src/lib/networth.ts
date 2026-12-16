import type { IsoDate, NetWorthRange } from "@finances/core";

export type Range = NetWorthRange;
const END_CHAR_PX = 8.6;
const END_TAG_PAD = 12;

export const endTagMargin = (labels: string[], base: number): number =>
  Math.max(
    base,
    END_TAG_PAD + Math.ceil(Math.max(0, ...labels.map((l) => l.length)) * END_CHAR_PX),
  );

export const RANGES: Range[] = ["1M", "3M", "6M", "YTD", "1Y", "ALL"];

export const parseRange = (raw: string | null): Range => RANGES.find((r) => r === raw) ?? "1Y";

export interface SeriesPoint {
  date: IsoDate;
  cents: number;
}
