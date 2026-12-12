import { formatDollars, formatPercent, type Goal, goalProgress } from "@finances/core";
import { useState } from "react";
import { deleteJson, patchJson, postJson } from "../api.ts";
import { Chip } from "../components/Chip.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead, ProgressBar } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { monthLabel } from "../lib/dates.ts";
import { deleteGoal, saveGoal } from "../lib/edits.ts";
import { GoalForm } from "./goals/GoalForm.tsx";

const blank = (): Goal => ({
  id: `local-${Date.now()}`,
  name: "",
  targetCents: 0,
  currentCents: 0,
  monthlyPlannedCents: 0,
});

export const Goals = () => {
  const { snapshot, editSnapshot, refresh } = useData();
  const [editing, setEditing] = useState<Goal | null>(null);
  const [error, run] = useAction({ exclusive: true });
  const creating = editing !== null && !snapshot.goals.some((g) => g.id === editing.id);

  const save = async (goal: Goal) => {
    const { id, ...body } = goal;
    const ok = await run(async () => {
      await editSnapshot(
        (s) => saveGoal(s, goal),
        () => (creating ? postJson("/api/goals", body) : patchJson(`/api/goals/${id}`, body)),
      );
      if (creating) await refresh();
    });
    if (ok) setEditing(null);
  };

  const remove = (id: string, name: string) =>
    window.confirm(`Delete the goal ${name}?`) &&
    run(() =>
      editSnapshot(
        (s) => deleteGoal(s, id),
        () => deleteJson(`/api/goals/${id}`),
      ),
    );

  return (
    <>
      <PageHead title="Goals">
        <button type="button" className="btn primary" onClick={() => setEditing(blank())}>
          Add goal
        </button>
      </PageHead>
      <ErrorText message={error} />
      {editing ? (
        <GoalForm
          key={editing.id}
          initial={editing}
          accounts={snapshot.accounts.filter((a) => !a.closedOn)}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      {snapshot.goals.length === 0 ? <p className="muted">No goals yet.</p> : null}
      <div className="cards">
        {snapshot.goals.map((g) => {
          const p = goalProgress(g, snapshot.accounts, snapshot.asOf);
          return (
            <section className="card pad" key={g.id} aria-label={g.name}>
              <h2>{g.name}</h2>
              <div className="num value">{formatDollars(p.savedCents)}</div>
              <div className="muted small num">of {formatDollars(g.targetCents)}</div>
              <ProgressBar pct={p.ratio} tone="good" />
              <div className="row-between small">
                {p.done ? (
                  <span>
                    <Chip tone="pos">Done</Chip>
                  </span>
                ) : (
                  <span className="num">{formatPercent(p.ratio, 0)}</span>
                )}
                {g.monthlyPlannedCents > 0 ? (
                  <span className="muted num">{formatDollars(g.monthlyPlannedCents)} a month</span>
                ) : null}
              </div>
              {!p.done && p.projectedMonth ? (
                <div className="row-between small">
                  <span className="muted">Projected</span>
                  <span className="num">{monthLabel(p.projectedMonth)}</span>
                </div>
              ) : null}
              <div className="actions">
                <button type="button" className="btn ghost" onClick={() => setEditing(g)}>
                  Edit
                </button>
                <button type="button" className="btn ghost" onClick={() => remove(g.id, g.name)}>
                  Delete
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
};
