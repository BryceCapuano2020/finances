import type { CompareChipFigure } from "../components/CompareChip.tsx";
import { formatDollars } from "./format.ts";

export const paceChip = (gapCents: number | null): CompareChipFigure | null =>
  gapCents === null || Math.round(Math.abs(gapCents) / 100) === 0
    ? null
    : {
        arrow: gapCents < 0 ? "down" : "up",
        amount: formatDollars(Math.abs(gapCents)),
        tone: gapCents < 0 ? "caution" : "pos",
      };
