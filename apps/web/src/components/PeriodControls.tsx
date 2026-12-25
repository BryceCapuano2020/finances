import { type PeriodKind, shiftPeriod, stepAllowed } from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useData } from "../data.tsx";
import { usePeriod, usePeriodLimits } from "../hooks/usePeriod.ts";
import { monthOnly, PERIOD_KINDS, withKind } from "../lib/periodView.ts";
import { action } from "../telemetry/action.ts";

const KIND_LABELS = { day: "Day", week: "Week", month: "Month", year: "Year" };

const usePeriodStep = (kinds: readonly PeriodKind[], loaded = false) => {
  const { today } = useData();
  const [picked, setPeriod] = usePeriod(loaded);
  const limits = usePeriodLimits(loaded);
  const period = kinds.length === 1 && kinds[0] === "month" ? monthOnly(picked, today) : picked;
  const step = (steps: number) => {
    if (stepAllowed(period, steps, limits)) setPeriod(shiftPeriod(period, steps));
  };
  return {
    today,
    period,
    setPeriod,
    step,
    allowed: (steps: number) => stepAllowed(period, steps, limits),
  };
};

const Arrow = ({ dir, allowed, onStep }: { dir: 1 | -1; allowed: boolean; onStep: () => void }) => (
  <button
    type="button"
    className="btn ghost"
    aria-label={dir < 0 ? "Previous period" : "Next period"}
    aria-disabled={!allowed}
    onClick={onStep}
  >
    {dir < 0 ? (
      <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
    ) : (
      <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
    )}
  </button>
);

export const MonthHead = ({ title, children }: { title: string; children?: ReactNode }) => {
  const { step, allowed } = usePeriodStep(["month"], true);
  return (
    <header className="page-head">
      <div className="period-controls month-title" {...action("budget.change-month")}>
        <Arrow dir={-1} allowed={allowed(-1)} onStep={() => step(-1)} />
        <h1 tabIndex={-1}>{title}</h1>
        <Arrow dir={1} allowed={allowed(1)} onStep={() => step(1)} />
      </div>
      {children ? <div className="aside">{children}</div> : null}
    </header>
  );
};

/** Previous and next around the period title. The title slot has a fixed width. */
export const PeriodStepper = ({ title }: { title: string }) => {
  const { step, allowed } = usePeriodStep(PERIOD_KINDS);
  return (
    <div className="period-controls period-stepper">
      <Arrow dir={-1} allowed={allowed(-1)} onStep={() => step(-1)} />
      <h1 tabIndex={-1}>{title}</h1>
      <Arrow dir={1} allowed={allowed(1)} onStep={() => step(1)} />
    </div>
  );
};

export const PeriodKinds = ({ kinds = PERIOD_KINDS }: { kinds?: readonly PeriodKind[] }) => {
  const { today, period, setPeriod } = usePeriodStep(kinds);
  return (
    <fieldset className="segmented period-kinds">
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
  );
};
