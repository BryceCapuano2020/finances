import type { NetWorthRange } from "@finances/core";
import type { SeriesPoint } from "@finances/views/investments";
import { NET_WORTH_RANGES } from "@finances/views/wealth-ranges";

export type { SeriesPoint };

export type Range = NetWorthRange;
const END_CHAR_PX = 8.6;
const END_TAG_PAD = 12;

export const endTagMargin = (labels: string[], base: number): number =>
  Math.max(
    base,
    END_TAG_PAD + Math.ceil(Math.max(0, ...labels.map((l) => l.length)) * END_CHAR_PX),
  );

export const RANGES: Range[] = NET_WORTH_RANGES;

export const parseRange = (raw: string | null): Range => RANGES.find((r) => r === raw) ?? "1Y";
