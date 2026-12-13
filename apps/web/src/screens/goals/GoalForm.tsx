import {
  type Account,
  addMonths,
  type Goal,
  goalFormErrors,
  goalProgress,
  type IsoDate,
  monthOf,
} from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { initialMoney, MoneyField, MoneyInput } from "../../components/MoneyField.tsx";
import { monthLabel } from "../../lib/dates.ts";
import { dollarsToCents } from "../../lib/moneyInput.ts";
import { AccountPicker } from "./AccountPicker.tsx";

export const GoalForm = ({
  initial,
  accounts,
  today,
  taken,
  onSave,
  onCancel,
}: {
  initial: Goal;
  accounts: Account[];
  today: IsoDate;
  taken: Map<string, string>;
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
  const errors = goalFormErrors({ name, target, linked: linked.length, current, monthly });
  const [tried, setTried] = useState(false);
  const shownErrors = tried ? errors : {};
  const first = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const start = monthOf(today);
  const months = Array.from({ length: 120 }, (_, i) => addMonths(start, i));
  if (month && !months.includes(month)) months.push(month);
  months.sort();
  const draft = (): Goal => ({
    ...initial,
    name: name.trim(),
    targetCents: targetCents ?? 0,
    currentCents: linked.length > 0 ? initial.currentCents : (currentCents ?? 0),
    monthlyPlannedCents: monthlyCents ?? 0,
    accountIds: linked,
    targetMonth: month,
  });
  const savedCents = goalProgress(draft(), accounts, today).savedCents;
  return (
    <section
      ref={card}
      className="card pad goal-card"
      aria-label={initial.name || "New goal"}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <form
        className="goal-form"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (Object.keys(errors).length === 0) onSave(draft());
        }}
      >
        <label className="field">
          Name
          <input
            ref={first}
            value={name}
            aria-invalid={shownErrors.name ? true : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {shownErrors.name ? <span className="field-error">{shownErrors.name}</span> : null}
        </label>
        <MoneyField label="Target" value={target} onChange={setTarget} error={shownErrors.target} />
        <label className="field">
          Target date
          <select aria-label="Target date" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">No date</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <MoneyField
          label="Monthly"
          value={monthly}
          onChange={setMonthly}
          error={shownErrors.monthly}
        />
        <AccountPicker
          accounts={accounts}
          linked={linked}
          onToggle={toggle}
          savedCents={savedCents}
          taken={taken}
          manual={
            <MoneyInput
              className="goal-saved-input"
              aria-label="Saved so far"
              aria-invalid={shownErrors.current ? true : undefined}
              value={current}
              onChange={setCurrent}
            />
          }
        />
        <div className="actions">
          <button type="submit" className="btn primary">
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
