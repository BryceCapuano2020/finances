import {
  type Account,
  accountRowName,
  type Goal,
  goalAccounts,
  takenAccounts,
} from "@finances/core";
import { Landmark, Target } from "lucide-react";
import { useMemo, useState } from "react";
import { deleteJson, patchJson, postJson } from "../../api.ts";
import { SavedChart, type Scrub } from "../../charts/ObjectCharts.tsx";
import { CompareChip } from "../../components/CompareChip.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import {
  ObjectLayout,
  ObjectSection,
  ProgressRing,
} from "../../components/object/ObjectLayout.tsx";
import { Empty, PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { GoalBalances } from "../../hooks/GoalBalances.tsx";
import { useGoalPace } from "../../hooks/useGoalPace.ts";
import { monthLabel } from "../../lib/dates.ts";
import { deleteGoal, reinsertGoals, saveGoal } from "../../lib/edits.ts";
import { formatDollars } from "../../lib/format.ts";
import {
  expireGoalRemoval,
  stageGoalRemoval,
  takeGoalRemoval,
  whileMerging,
} from "../../lib/goalRemoval.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import { paceChip } from "../../lib/objectChips.ts";
import { navigate } from "../../router.ts";
import { AccountsEditor, MoneyEditor, MonthEditor, TextEditor } from "./goalEditors.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

const useGoalWrite = (goal: Goal, reload: () => void) => {
  const { editSnapshot } = useData();
  const toast = useToast();
  const write = (next: Goal) => {
    const { id, ...body } = next;
    return editSnapshot(
      (s) => saveGoal(s, next),
      () => patchJson(`/api/goals/${id}`, body),
    );
  };
  return async (patch: Partial<Goal>, what: string) => {
    const before = goal;
    await write({ ...goal, ...patch });
    reload();
    toast.show(`${what} saved`, {
      label: "Undo",
      run: async () => {
        await write(before);
        reload();
      },
    });
  };
};

export const GoalObject = (props: ObjectProps) => {
  const goal = useData().snapshot.goals.find((g) => g.id === props.id);
  return goal ? (
    <GoalBalances background>
      <GoalView {...props} goal={goal} />
    </GoalBalances>
  ) : null;
};

const GoalView = ({ goal, variant, onClose }: ObjectProps & { goal: Goal }) => {
  const { snapshot, allAccounts, editSnapshot, refresh } = useData();
  const toast = useToast();
  const target = useMemo(() => ({ kind: "goal" as const, id: goal.id }), [goal.id]);
  const { history, progress, saved, pace } = useGoalPace(goal);
  const change = useGoalWrite(goal, history.retry);
  const [scrub, setScrub] = useState<Scrub | null>(null);
  const nameOf = (a: Account) => accountRowName(allAccounts.find((r) => r.id === a.id) ?? a);
  const linked = goal.accountIds ?? [];
  const funding = snapshot.accounts.filter((a) => linked.includes(a.id));
  const pickable = goalAccounts(snapshot.accounts).map((a) => ({ ...a, name: nameOf(a) }));
  const chip = paceChip(pace.gapCents);

  const remove = async () => {
    const order = snapshot.goals.map((g) => g.id);
    await editSnapshot(
      (s) => deleteGoal(s, goal.id),
      () => deleteJson(`/api/goals/${goal.id}`),
    );
    if (variant === "page") navigate("#/plan/goals");
    else onClose();
    const { goals } = stageGoalRemoval(goal, order);
    whileMerging(() =>
      toast.show(goals.length === 1 ? `Deleted ${goal.name}` : `${goals.length} removed`, {
        label: "Undo",
        run: async () => {
          const removed = takeGoalRemoval();
          await editSnapshot(
            (s) => reinsertGoals(s, removed.goals, removed.order),
            async () => {
              for (const { id: _id, ...body } of removed.goals) await postJson("/api/goals", body);
            },
          );
          await refresh();
        },
        onExpire: expireGoalRemoval,
      }),
    );
  };

  return (
    <ObjectLayout
      variant={variant}
      target={target}
      label={`${goal.name} details`}
      icon={
        <ProgressRing ratio={progress.ratio}>
          <Target size={22} strokeWidth={1.5} aria-hidden="true" />
        </ProgressRing>
      }
      name={goal.name}
      figure={{
        label: "Saved",
        cents: saved,
        chip: chip ? <CompareChip chip={chip} versus="pace" /> : null,
      }}
      scrub={scrub}
      onDelete={remove}
      nameEditor={(close) => (
        <TextEditor
          label="name"
          value={goal.name}
          onSave={(name) => change({ name }, "Name").then(close)}
          onCancel={close}
        />
      )}
      figureEditor={
        linked.length === 0
          ? (close) => (
              <MoneyEditor
                label="saved"
                cents={goal.currentCents}
                onSave={(currentCents) => change({ currentCents }, "Saved").then(close)}
                onCancel={close}
              />
            )
          : undefined
      }
      onClose={onClose}
    >
      <div className="obj-props">
        <PropertyRow
          label="Target"
          editor={(close) => (
            <MoneyEditor
              label="target"
              cents={goal.targetCents}
              required
              onSave={(targetCents) => change({ targetCents }, "Target").then(close)}
              onCancel={close}
            />
          )}
        >
          <span className="num">{formatDollars(goal.targetCents)}</span>
        </PropertyRow>
        <PropertyRow
          label="Monthly plan"
          editor={(close) => (
            <MoneyEditor
              label="monthly plan"
              cents={goal.monthlyPlannedCents}
              onSave={(monthlyPlannedCents) =>
                change({ monthlyPlannedCents }, "Monthly plan").then(close)
              }
              onCancel={close}
            />
          )}
        >
          {goal.monthlyPlannedCents > 0 ? (
            <span className="num">{plannedLabel(goal.monthlyPlannedCents)}</span>
          ) : (
            <Empty />
          )}
        </PropertyRow>
        <PropertyRow
          label="Target month"
          editor={(close) => (
            <MonthEditor
              label="target month"
              value={goal.targetMonth ?? ""}
              today={snapshot.asOf}
              onSave={(targetMonth) => change({ targetMonth }, "Target month").then(close)}
              onCancel={close}
            />
          )}
        >
          {goal.targetMonth ? monthLabel(goal.targetMonth) : <Empty />}
        </PropertyRow>
        <PropertyRow
          label="Accounts"
          editor={(close) => (
            <AccountsEditor
              accounts={pickable}
              linked={linked}
              taken={takenAccounts(snapshot.goals, goal.id)}
              onSave={(accountIds) => change({ accountIds }, "Accounts").then(close)}
              onCancel={close}
            />
          )}
        >
          {funding.length > 0 ? funding.map(nameOf).join(", ") : <Empty />}
        </PropertyRow>
      </div>
      <div className="obj-chart-wrap">
        <SavedChart
          saved={pace.saved}
          pace={pace.pace}
          projected={pace.projected}
          status={pace.status}
          targetMonth={goal.targetMonth}
          onScrub={setScrub}
        />
      </div>
      {funding.length > 0 ? (
        <ObjectSection title="Funding accounts">
          <ul className="obj-rows">
            {funding.map((a) => (
              <li key={a.id}>
                <a className="obj-row" href="#/wealth" data-account-link={a.id}>
                  <Landmark size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span className="obj-row-main">{nameOf(a)}</span>
                  <span className="num">{formatDollars(a.balanceCents)}</span>
                </a>
              </li>
            ))}
          </ul>
        </ObjectSection>
      ) : null}
      <ObjectSection title="History">
        <HistoryList
          batches={history.batches}
          nameOf={history.nameOf}
          busyId={history.busyId}
          status={history.status}
          onRetry={history.retry}
          onUndo={history.undo}
        />
      </ObjectSection>
    </ObjectLayout>
  );
};
