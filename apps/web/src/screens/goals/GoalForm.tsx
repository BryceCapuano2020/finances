import type { Goal } from "@finances/core";
import { useState } from "react";
import { initialMoney, MoneyField } from "../../components/MoneyField.tsx";
import { Card } from "../../components/ui.tsx";
import { dollarsToCents } from "../../lib/moneyInput.ts";

export const GoalForm = ({
  initial,
  onSave,
  onCancel,
}: {
  initial: Goal;
  onSave: (goal: Goal) => void;
  onCancel: () => void;
}) => {
  const [name, setName] = useState(initial.name);
  const [target, setTarget] = useState(
    initialMoney(initial.name ? initial.targetCents : undefined),
  );
  const [current, setCurrent] = useState(initialMoney(initial.currentCents));
  const [monthly, setMonthly] = useState(initialMoney(initial.monthlyPlannedCents));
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
            });
        }}
      >
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <MoneyField label="Target" value={target} onChange={setTarget} />
        <MoneyField label="Saved so far" value={current} onChange={setCurrent} />
        <MoneyField label="Planned a month" value={monthly} onChange={setMonthly} />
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
