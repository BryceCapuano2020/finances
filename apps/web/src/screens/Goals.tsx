import {
  accountRowName,
  type Goal,
  goalAccounts,
  goalContributions,
  goalProgress,
  takenAccounts,
} from "@finances/core";
import { useRef, useState } from "react";
import { postJson } from "../api.ts";
import { Drawer } from "../components/Drawer.tsx";
import { ErrorText } from "../components/ErrorText.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { GoalBalances } from "../hooks/GoalBalances.tsx";
import { useAction } from "../hooks/useAction.ts";
import { useOpenObject } from "../hooks/useOpenObject.ts";
import { saveGoal } from "../lib/edits.ts";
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
  const { snapshot, allAccounts, editSnapshot, refresh } = useData();
  const toast = useToast();
  const [creating, setCreating] = useState<Goal | null>(null);
  const [error, run] = useAction({ exclusive: true });
  const openObject = useOpenObject();
  const addButton = useRef<HTMLButtonElement>(null);
  const draftRef = useRef<Goal | null>(null);

  const finish = () => {
    setCreating(null);
    requestAnimationFrame(() => addButton.current?.focus());
  };

  const save = async (goal: Goal) => {
    const { id: _id, ...body } = goal;
    const ok = await run(async () => {
      await editSnapshot(
        (s) => saveGoal(s, goal),
        () => postJson("/api/goals", body),
      );
      await refresh();
    });
    if (ok) finish();
  };

  const close = () => {
    const kept = draftRef.current;
    if (creating && kept && goalChanged(creating, kept))
      toast.show(`Discarded changes to ${creating.name || "new goal"}`, {
        label: "Undo",
        run: () => setCreating(kept),
      });
    finish();
  };

  return (
    <GoalBalances>
      <PageHead title="Goals">
        <button
          ref={addButton}
          type="button"
          className="btn primary"
          disabled={creating !== null}
          onClick={() => setCreating(blank())}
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
            progress={goalProgress(
              g,
              snapshot.accounts,
              snapshot.asOf,
              goalContributions(snapshot.transactions, g.id),
            )}
            onOpen={() => openObject({ kind: "goal", id: g.id })}
          />
        ))}
      </div>
      {creating ? (
        <Drawer label="New goal" onClose={close}>
          <GoalForm
            key={creating.id}
            initial={creating}
            accounts={goalAccounts(snapshot.accounts).map((a) => ({
              ...a,
              name: accountRowName(allAccounts.find((r) => r.id === a.id) ?? a),
            }))}
            today={snapshot.asOf}
            taken={takenAccounts(snapshot.goals, creating.id)}
            draftRef={draftRef}
            onSave={save}
            onCancel={close}
          />
        </Drawer>
      ) : null}
    </GoalBalances>
  );
};
