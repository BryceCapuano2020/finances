import { formatPercent, type Goal, type GoalProgress, shownSavedCents } from "@finances/core";
import type { Ref } from "react";
import { Chip } from "../../components/Chip.tsx";
import { ProgressBar } from "../../components/ui.tsx";
import { monthLabel } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";

export const GoalCard = ({
  goal,
  progress: p,
  onEdit,
  onOpen,
  onDelete,
  locked,
  ref,
}: {
  ref?: Ref<HTMLElement>;
  goal: Goal;
  progress: GoalProgress;
  onEdit: () => void;
  onOpen: () => void;
  onDelete: () => void;
  locked: boolean;
}) => (
  <section className="card pad goal-card" aria-label={goal.name} ref={ref}>
    <h2>
      <button type="button" className="obj-link" data-open-goal={goal.id} onClick={onOpen}>
        {goal.name}
      </button>
    </h2>
    <div className="num value">{formatDollars(shownSavedCents(goal, p))}</div>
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
        <span className="muted num">{plannedLabel(goal.monthlyPlannedCents)} a month</span>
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
          {p.late ? <Chip tone="caution">Late</Chip> : null} {monthLabel(p.projectedMonth)}
        </span>
      </div>
    ) : null}
    <div className="actions goal-actions">
      <button
        type="button"
        className="btn ghost"
        data-edit={goal.id}
        disabled={locked}
        onClick={onEdit}
      >
        Edit
      </button>
      <button type="button" className="btn ghost" disabled={locked} onClick={onDelete}>
        Delete
      </button>
    </div>
  </section>
);
