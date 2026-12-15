import {
  type Account,
  accountRowName,
  accountSavedSeries,
  changeSavedSeries,
  type Goal,
  goalAccounts,
  goalPace,
  goalProgress,
  shownSavedCents,
  takenAccounts,
} from "@finances/core";
import { Landmark, Target } from "lucide-react";
import { useMemo } from "react";
import { patchJson } from "../../api.ts";
import { SavedChart } from "../../charts/ObjectCharts.tsx";
import { HistoryList } from "../../components/object/HistoryList.tsx";
import { ObjectLayout, ObjectSection } from "../../components/object/ObjectLayout.tsx";
import { PropertyRow } from "../../components/object/PropertyRow.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useAccountHistory } from "../../hooks/useAccountHistory.ts";
import { useActivity } from "../../hooks/useActivity.ts";
import { monthLabel } from "../../lib/dates.ts";
import { saveGoal } from "../../lib/edits.ts";
import { formatDollars } from "../../lib/format.ts";
import { plannedLabel } from "../../lib/moneyInput.ts";
import { AccountsEditor, MoneyEditor, MonthEditor, TextEditor } from "./goalEditors.tsx";
import type { ObjectProps } from "./ObjectView.tsx";

const YEAR_DAYS = 365;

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
  return goal ? <GoalView {...props} goal={goal} /> : null;
};

const GoalView = ({ goal, variant, onClose }: ObjectProps & { goal: Goal }) => {
  const { snapshot, allAccounts } = useData();
  const target = useMemo(() => ({ kind: "goal" as const, id: goal.id }), [goal.id]);
  const history = useActivity(null, target);
  const balances = useAccountHistory(YEAR_DAYS);
  const change = useGoalWrite(goal, history.retry);
  const nameOf = (a: Account) => accountRowName(allAccounts.find((r) => r.id === a.id) ?? a);

  const progress = goalProgress(goal, snapshot.accounts, snapshot.asOf);
  const saved = shownSavedCents(goal, progress);
  const linked = goal.accountIds ?? [];
  const series = linked.length
    ? accountSavedSeries(balances, linked)
    : changeSavedSeries(history.batches, goal.id);
  const pace = goalPace(goal, series, saved, snapshot.asOf);
  const funding = snapshot.accounts.filter((a) => linked.includes(a.id));
  const pickable = goalAccounts(snapshot.accounts).map((a) => ({ ...a, name: nameOf(a) }));

  return (
    <ObjectLayout
      variant={variant}
      target={target}
      label={`${goal.name} details`}
      icon={<Target size={32} strokeWidth={1.5} aria-hidden="true" />}
      name={goal.name}
      figure={{ label: "Saved", value: formatDollars(saved) }}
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
            <span className="muted">None</span>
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
          {goal.targetMonth ? monthLabel(goal.targetMonth) : <span className="muted">None</span>}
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
          {funding.length > 0 ? (
            funding.map(nameOf).join(", ")
          ) : (
            <span className="muted">None</span>
          )}
        </PropertyRow>
      </div>
      <SavedChart saved={pace.saved} pace={pace.pace} status={pace.status} />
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
          onUndo={history.undo}
        />
      </ObjectSection>
    </ObjectLayout>
  );
};
