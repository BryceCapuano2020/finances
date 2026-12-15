import { formatPercent, type Goal, type GoalProgress, shownSavedCents } from "@finances/core";
import { Check, Clock } from "lucide-react";
import type { Ref } from "react";
import { ProgressBar } from "../../components/ui.tsx";
import { useGoalPace } from "../../hooks/useGoalPace.ts";
import { monthLabel } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import { action } from "../../telemetry/action.ts";

const BAR_TONE = { ahead: "good", behind: "warn", none: "accent" } as const;

export const GoalCard = ({
  goal,
  progress: p,
  onOpen,
  ref,
}: {
  ref?: Ref<HTMLElement>;
  goal: Goal;
  progress: GoalProgress;
  onOpen: () => void;
}) => {
  const { pace } = useGoalPace(goal);
  const status = pace.status;
  const projectedMonth = pace.projectedMonth ?? p.projectedMonth;
  const late = pace.projectedMonth ? pace.late : p.late;
  const onTarget =
    !p.done && !late && projectedMonth !== undefined && projectedMonth === goal.targetMonth;
  return (
    <section className="card pad goal-card" aria-label={goal.name} ref={ref}>
      <h2>
        <button
          type="button"
          className="obj-link"
          data-open-goal={goal.id}
          {...action("goals.open")}
          onClick={onOpen}
        >
          {goal.name}
        </button>
      </h2>
      <div className="num value">{formatDollars(shownSavedCents(goal, p))}</div>
      <div className="muted small num">of {formatDollars(goal.targetCents)}</div>
      <ProgressBar pct={p.ratio} tone={p.done ? "good" : BAR_TONE[status ?? "none"]} />
      <div className="row-between small">
        {p.done ? (
          <span>
            <span className="goal-done">
              <Check size={16} strokeWidth={2} aria-hidden="true" />
              <span className="sr">Done</span>
            </span>
          </span>
        ) : (
          <span className="num">{formatPercent(p.ratio, 0)}</span>
        )}
        {goal.monthlyPlannedCents > 0 ? (
          <span className="muted num">{plannedLabel(goal.monthlyPlannedCents)} a month</span>
        ) : null}
      </div>
      {goal.targetMonth ? (
        <div className="row-between small">
          <span className="muted">Target month</span>
          <span className="num">
            {onTarget ? (
              <span className="goal-on-time">
                <Check size={14} strokeWidth={2} aria-hidden="true" />
                <span className="sr">On track</span>
              </span>
            ) : null}{" "}
            {monthLabel(goal.targetMonth)}
          </span>
        </div>
      ) : null}
      {!p.done && projectedMonth && !onTarget ? (
        <div className="row-between small">
          <span className="muted">Projected</span>
          <span className="num">
            {late ? (
              <span className="goal-late">
                <Clock size={14} strokeWidth={2} aria-hidden="true" />
                <span className="sr">Late</span>
              </span>
            ) : null}{" "}
            {monthLabel(projectedMonth)}
          </span>
        </div>
      ) : null}
    </section>
  );
};
