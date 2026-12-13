import { type Account, type Goal, goalProgress, type IsoDate } from "@finances/core";
import { useState } from "react";
import { initialMoney, MoneyField } from "../../components/MoneyField.tsx";
import { dollarsToCents, groupMoney } from "../../lib/moneyInput.ts";
import { AccountPicker } from "./AccountPicker.tsx";

export const GoalForm = ({
  initial,
  accounts,
  today,
  onSave,
  onCancel,
}: {
  initial: Goal;
  accounts: Account[];
  today: IsoDate;
  onSave: (goal: Goal) => void;
  onCancel: () => void;
}) => {
  const [name, setName] = useState(initial.name);
  const [target, setTarget] = useState(
    initialMoney(initial.name ? initial.targetCents : undefined),
  );
  const [current, setCurrent] = useState(
    initialMoney(initial.name ? initial.currentCents : undefined),
  );
  const [monthly, setMonthly] = useState(
    initialMoney(initial.name ? initial.monthlyPlannedCents : undefined),
  );
  const [month, setMonth] = useState(initial.targetMonth ?? "");
  const shown = new Set(accounts.map((a) => a.id));
  const [linked, setLinked] = useState((initial.accountIds ?? []).filter((id) => shown.has(id)));
  const toggle = (id: string) =>
    setLinked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const targetCents = dollarsToCents(target);
  const optionalCents = (text: string) => (text.trim() === "" ? 0 : dollarsToCents(text));
  const currentCents = optionalCents(current);
  const monthlyCents = optionalCents(monthly);
  const valid =
    name.trim() !== "" && targetCents !== null && currentCents !== null && monthlyCents !== null;
  const draft = (): Goal => ({
    ...initial,
    name: name.trim(),
    targetCents: targetCents ?? 0,
    currentCents: currentCents ?? 0,
    monthlyPlannedCents: monthlyCents ?? 0,
    accountIds: linked,
    targetMonth: month,
  });
  const savedCents = goalProgress(draft(), accounts, today).savedCents;
  return (
    <section className="card pad goal-card" aria-label={initial.name || "New goal"}>
      <form
        className="goal-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave(draft());
        }}
      >
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <MoneyField label="Target" value={target} onChange={setTarget} />
        <label className="field">
          Target date
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <MoneyField label="Monthly" value={monthly} onChange={setMonthly} />
        <AccountPicker
          accounts={accounts}
          linked={linked}
          onToggle={toggle}
          savedCents={savedCents}
          manual={
            <input
              className="goal-saved-input"
              aria-label="Saved so far"
              inputMode="decimal"
              value={current}
              onChange={(e) => setCurrent(groupMoney(e.target.value))}
            />
          }
        />
        <div className="actions">
          <button type="submit" className="btn primary" disabled={!valid}>
            Save
          </button>
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
};
