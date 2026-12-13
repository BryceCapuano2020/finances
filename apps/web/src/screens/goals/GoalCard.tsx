import { formatDollars, formatPercent, type Goal, type GoalProgress } from "@finances/core";
import { Chip } from "../../components/Chip.tsx";
import { ProgressBar } from "../../components/ui.tsx";
import { monthLabel } from "../../lib/dates.ts";

export const GoalCard = ({
  goal,
  progress: p,
  onEdit,
  onDelete,
}: {
  goal: Goal;
  progress: GoalProgress;
  onEdit: () => void;
  onDelete: () => void;
}) => (
  <section className="card pad goal-card" aria-label={goal.name}>
    <h2>{goal.name}</h2>
    <div className="num value">{formatDollars(p.savedCents)}</div>
    <div className="muted small num">of {formatDollars(goal.targetCents)}</div>
    <ProgressBar pct={p.ratio} tone="good" />
    <div className="row-between small">
      {p.done ? (
        <span>
          <Chip tone="pos">Done</Chip>
        </span>
      ) : (
        <span className="num">{formatPercent(p.ratio, 0)}</span>
      )}
      {goal.monthlyPlannedCents > 0 ? (
        <span className="muted num">{formatDollars(goal.monthlyPlannedCents)} a month</span>
      ) : null}
    </div>
    {goal.targetMonth ? (
      <div className="row-between small">
        <span className="muted">Target date</span>
        <span className="num">{monthLabel(goal.targetMonth)}</span>
      </div>
    ) : null}
    {!p.done && p.projectedMonth ? (
      <div className="row-between small">
        <span className="muted">Projected</span>
        <span className="num">
          {p.late ? <Chip tone="neg">Late</Chip> : null} {monthLabel(p.projectedMonth)}
        </span>
      </div>
    ) : null}
    <div className="actions goal-actions">
      <button type="button" className="btn ghost" onClick={onEdit}>
        Edit
      </button>
      <button type="button" className="btn ghost" onClick={onDelete}>
        Delete
      </button>
    </div>
  </section>
);
