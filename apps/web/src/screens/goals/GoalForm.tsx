import type { Account, Goal } from "@finances/core";
import { useState } from "react";
import { initialMoney, MoneyField } from "../../components/MoneyField.tsx";
import { Card } from "../../components/ui.tsx";
import { dollarsToCents } from "../../lib/moneyInput.ts";

export const GoalForm = ({
  initial,
  accounts,
  onSave,
  onCancel,
}: {
  initial: Goal;
  accounts: Account[];
  onSave: (goal: Goal) => void;
  onCancel: () => void;
}) => {
  const [name, setName] = useState(initial.name);
  const [target, setTarget] = useState(
    initialMoney(initial.name ? initial.targetCents : undefined),
  );
  const [current, setCurrent] = useState(initialMoney(initial.currentCents));
  const [monthly, setMonthly] = useState(initialMoney(initial.monthlyPlannedCents));
  const [linked, setLinked] = useState(initial.accountIds ?? []);
  const toggle = (id: string) =>
    setLinked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const targetCents = dollarsToCents(target);
  const currentCents = dollarsToCents(current);
  const monthlyCents = dollarsToCents(monthly);
  const valid =
    name.trim() !== "" && targetCents !== null && currentCents !== null && monthlyCents !== null;
  return (
    <Card title={initial.name ? `Edit ${initial.name}` : "New goal"}>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid)
            onSave({
              ...initial,
              name: name.trim(),
              targetCents,
              currentCents,
              monthlyPlannedCents: monthlyCents,
              accountIds: linked,
            });
        }}
      >
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <MoneyField label="Target" value={target} onChange={setTarget} />
        {linked.length === 0 ? (
          <MoneyField label="Saved so far" value={current} onChange={setCurrent} />
        ) : null}
        <MoneyField label="Planned a month" value={monthly} onChange={setMonthly} />
        <fieldset className="field">
          <legend>Accounts</legend>
          {accounts.map((a) => (
            <label className="check-row" key={a.id}>
              <input
                type="checkbox"
                checked={linked.includes(a.id)}
                onChange={() => toggle(a.id)}
              />
              {a.name}
            </label>
          ))}
        </fieldset>
        <div className="actions">
          <button type="submit" className="btn primary" disabled={!valid}>
            Save
          </button>
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Card>
  );
};
