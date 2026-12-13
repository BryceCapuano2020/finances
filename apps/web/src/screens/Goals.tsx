import { type Goal, goalAccounts, goalProgress } from "@finances/core";
import { useState } from "react";
import { deleteJson, patchJson, postJson } from "../api.ts";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { deleteGoal, saveGoal } from "../lib/edits.ts";
import { GoalCard } from "./goals/GoalCard.tsx";
import { GoalForm } from "./goals/GoalForm.tsx";

const blank = (): Goal => ({
  id: `local-${Date.now()}`,
  name: "",
  targetCents: 0,
  currentCents: 0,
  monthlyPlannedCents: 0,
});

export const Goals = () => {
  const { snapshot, demo, editSnapshot, refresh } = useData();
  const toast = useToast();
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

  const remove = (goal: Goal) =>
    run(async () => {
      await editSnapshot(
        (s) => deleteGoal(s, goal.id),
        () => deleteJson(`/api/goals/${goal.id}`),
      );
      toast.show(`Deleted ${goal.name}`, {
        label: "Undo",
        run: () => restore(goal),
      });
    });

  const restore = async ({ id, ...body }: Goal) => {
    const back = demo ? { id, ...body } : await postJson<Goal>("/api/goals", body);
    await editSnapshot(
      (s) => saveGoal(s, back),
      async () => {},
    );
    await refresh();
  };

  const form = (goal: Goal) => (
    <GoalForm
      key={goal.id}
      initial={goal}
      accounts={goalAccounts(snapshot.accounts)}
      today={snapshot.asOf}
      onSave={save}
      onCancel={() => setEditing(null)}
    />
  );

  return (
    <>
      <PageHead title="Goals">
        <button type="button" className="btn primary" onClick={() => setEditing(blank())}>
          Add goal
        </button>
      </PageHead>
      <ErrorText message={error} />
      {snapshot.goals.length === 0 && !creating ? <p className="muted">No goals yet.</p> : null}
      <div className="cards">
        {snapshot.goals.map((g) =>
          editing?.id === g.id ? (
            form(editing)
          ) : (
            <GoalCard
              key={g.id}
              goal={g}
              progress={goalProgress(g, snapshot.accounts, snapshot.asOf)}
              onEdit={() => setEditing(g)}
              onDelete={() => remove(g)}
            />
          ),
        )}
        {creating && editing ? form(editing) : null}
      </div>
    </>
  );
};
