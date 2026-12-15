import { type PeriodKind, shiftPeriod, stepAllowed } from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useData } from "../data.tsx";
import { usePeriod, usePeriodLimits } from "../hooks/usePeriod.ts";
import { monthOnly, PERIOD_KINDS, withKind } from "../lib/periodView.ts";

const KIND_LABELS = { day: "Day", week: "Week", month: "Month", year: "Year" };

export const PeriodControls = ({ kinds = PERIOD_KINDS }: { kinds?: readonly PeriodKind[] }) => {
  const { today } = useData();
  const [picked, setPeriod] = usePeriod();
  const limits = usePeriodLimits();
  const period = kinds.length === 1 && kinds[0] === "month" ? monthOnly(picked, today) : picked;
  const step = (steps: number) => {
    if (stepAllowed(period, steps, limits)) setPeriod(shiftPeriod(period, steps));
  };
  return (
    <div className="period-controls">
      <button
        type="button"
        className="btn ghost"
        aria-label="Previous period"
        aria-disabled={!stepAllowed(period, -1, limits)}
        onClick={() => step(-1)}
      >
        <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <fieldset className="segmented">
        <legend className="sr">Period</legend>
        {kinds.map((kind) => (
          <button
            key={kind}
            type="button"
            className={kind === period.kind ? "on" : ""}
            aria-pressed={kind === period.kind}
            onClick={() => setPeriod(withKind(period, kind, today))}
          >
            {KIND_LABELS[kind]}
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        className="btn ghost"
        aria-label="Next period"
        aria-disabled={!stepAllowed(period, 1, limits)}
        onClick={() => step(1)}
      >
        <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
};
