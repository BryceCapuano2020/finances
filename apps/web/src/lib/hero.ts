import { differenceCents } from "@finances/core";
import { heroChip as chip } from "@finances/views/hero";
import { formatDollars, viewOptions } from "./format.ts";

export {
  projectedVisible,
  type SpendingChart,
  spendingView,
  tintFor,
} from "@finances/views/hero";

export const heroGap = (current: number, reference: number): number =>
  differenceCents(current, reference, viewOptions().whole);

export const heroChip = (deltaCents: number, usualCents?: number) =>
  chip({ formatDollars }, deltaCents, usualCents);
