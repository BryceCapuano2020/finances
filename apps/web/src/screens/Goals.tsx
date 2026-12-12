import { formatDollars, formatPercent, type Goal } from "@finances/core";
import { useState } from "react";
import { deleteJson, patchJson, postJson } from "../api.ts";
import { ErrorText } from "../components/ErrorText.tsx";
import { PageHead, ProgressBar } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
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
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      {snapshot.goals.length === 0 ? <p className="muted">No goals yet.</p> : null}
      <div className="cards">
        {snapshot.goals.map((g) => {
          const pct = g.targetCents ? g.currentCents / g.targetCents : 0;
          return (
            <section className="card pad" key={g.id} aria-label={g.name}>
              <h2>{g.name}</h2>
              <div className="num value">{formatDollars(g.currentCents)}</div>
              <div className="muted small num">of {formatDollars(g.targetCents)}</div>
              <ProgressBar pct={pct} tone="good" />
              <div className="row-between small">
                <span className="num">{formatPercent(pct, 0)}</span>
                <span className="muted num">{formatDollars(g.monthlyPlannedCents)} a month</span>
              </div>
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
