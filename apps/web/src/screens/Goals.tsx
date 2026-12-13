import {
  accountRowName,
  type Goal,
  goalAccounts,
  goalProgress,
  takenAccounts,
} from "@finances/core";
import { useRef, useState } from "react";
import { deleteJson, patchJson, postJson } from "../api.ts";
import { Drawer } from "../components/Drawer.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { deleteGoal, saveGoal } from "../lib/edits.ts";
import { goalChanged } from "./goals/changed.ts";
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
  const { snapshot, allAccounts, demo, editSnapshot, refresh } = useData();
  const toast = useToast();
  const [editing, setEditing] = useState<Goal | null>(null);
  const [error, run] = useAction({ exclusive: true });
  const addButton = useRef<HTMLButtonElement>(null);
  const lastDelete = useRef(0);
  const draftRef = useRef<Goal | null>(null);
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
    if (ok) finish(goal.id);
  };

  const close = (id: string) => {
    const kept = draftRef.current;
    if (editing && kept && goalChanged(editing, kept))
      toast.show(`Discarded changes to ${editing.name || "new goal"}`, {
        label: "Undo",
        run: () => setEditing(kept),
      });
    finish(id);
  };

  const finish = (id: string) => {
    setEditing(null);
    requestAnimationFrame(() =>
      (
        document.querySelector<HTMLElement>(`[data-edit="${CSS.escape(id)}"]`) ?? addButton.current
      )?.focus(),
    );
  };

  const remove = (goal: Goal) => {
    if (Date.now() - lastDelete.current < 700) return;
    lastDelete.current = Date.now();
    addButton.current?.focus();
    return run(async () => {
      const index = snapshot.goals.findIndex((g) => g.id === goal.id);
      await editSnapshot(
        (s) => deleteGoal(s, goal.id),
        () => deleteJson(`/api/goals/${goal.id}`),
      );
      toast.show(`Deleted ${goal.name}`, {
        label: "Undo",
        run: () => restore(goal, index),
      });
    });
  };

  const restore = async ({ id, ...body }: Goal, index: number) => {
    const back = demo ? { id, ...body } : await postJson<Goal>("/api/goals", body);
    await editSnapshot(
      (s) => ({ ...s, goals: s.goals.toSpliced(Math.min(index, s.goals.length), 0, back) }),
      async () => {},
    );
  };

  return (
    <>
      <PageHead title="Goals">
        <button
          ref={addButton}
          type="button"
          className="btn primary"
          disabled={editing !== null}
          onClick={() => setEditing(blank())}
        >
          Add goal
        </button>
      </PageHead>
      <ErrorText message={error} />
      {snapshot.goals.length === 0 && !creating ? <p className="muted">No goals yet.</p> : null}
      <div className="cards">
        {snapshot.goals.map((g) => (
          <GoalCard
            key={g.id}
            goal={g}
            progress={goalProgress(g, snapshot.accounts, snapshot.asOf)}
            locked={editing !== null}
            onEdit={() => setEditing(g)}
            onDelete={() => remove(g)}
          />
        ))}
      </div>
      {editing ? (
        <Drawer
          label={creating ? "New goal" : `Edit ${editing.name}`}
          onClose={() => close(editing.id)}
        >
          <GoalForm
            key={editing.id}
            initial={editing}
            accounts={goalAccounts(snapshot.accounts).map((a) => ({
              ...a,
              name: accountRowName(allAccounts.find((r) => r.id === a.id) ?? a),
            }))}
            today={snapshot.asOf}
            taken={takenAccounts(snapshot.goals, editing.id)}
            draftRef={draftRef}
            onSave={save}
            onCancel={() => close(editing.id)}
          />
        </Drawer>
      ) : null}
    </>
  );
};
