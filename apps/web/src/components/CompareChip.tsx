import { ArrowDown, ArrowUp } from "lucide-react";
import type { heroChip } from "../lib/hero.ts";

export type CompareChipFigure = NonNullable<ReturnType<typeof heroChip>>;

export const CompareChip = ({ chip, versus }: { chip: CompareChipFigure; versus: string }) => (
  <span className={`chip compare-chip ${chip.tone !== "neutral" ? chip.tone : ""}`}>
    {chip.arrow === "down" ? (
      <ArrowDown size={14} strokeWidth={2} aria-hidden="true" />
    ) : (
      <ArrowUp size={14} strokeWidth={2} aria-hidden="true" />
    )}
    <span className="sr">
      {chip.arrow === "down" ? "Down" : "Up"} {chip.amount} versus {versus}
    </span>
    <span aria-hidden="true">{chip.amount}</span>
  </span>
);
