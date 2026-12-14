import {
  type Account,
  addMonths,
  type Goal,
  goalFormErrors,
  goalProgress,
  type IsoDate,
  monthOf,
  shownSavedCents,
} from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { initialMoney, MoneyField, MoneyInput } from "../../components/MoneyField.tsx";
import { monthLabel } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { dollarsToCents } from "../../lib/moneyInput.ts";
import { AccountPicker } from "./AccountPicker.tsx";

const wholeMoney = (cents: number): string => (cents === 0 ? "" : formatDollars(cents));

export const GoalForm = ({
  initial,
  accounts,
  today,
  taken,
  draftRef,
  onSave,
  onCancel,
}: {
  initial: Goal;
  accounts: Account[];
  today: IsoDate;
  taken: Map<string, string>;
  draftRef: { current: Goal | null };
  onSave: (goal: Goal) => void;
  onCancel: () => void;
}) => {
  const [name, setName] = useState(initial.name);
  const [target, setTarget] = useState(initialMoney(initial.targetCents));
  const [current, setCurrent] = useState(wholeMoney(initial.currentCents));
  const [monthly, setMonthly] = useState(initialMoney(initial.monthlyPlannedCents));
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
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    first.current?.focus({ preventScroll: true });
  }, []);
  const start = monthOf(today);
  const months = Array.from({ length: 120 }, (_, i) => addMonths(start, i));
  if (month && !months.includes(month)) months.push(month);
  months.sort();
  const draft = (): Goal => ({
    ...initial,
    name: name.trim(),
    targetCents: targetCents ?? 0,
    currentCents:
      linked.length > 0 || current === wholeMoney(initial.currentCents)
        ? initial.currentCents
        : (currentCents ?? 0),
    monthlyPlannedCents: monthlyCents ?? 0,
    accountIds: linked,
    targetMonth: month,
  });
  const preview = draft();
  draftRef.current = preview;
  const savedCents = shownSavedCents(preview, goalProgress(preview, accounts, today));
  return (
    <>
      <h2>{initial.name || "New goal"}</h2>
      <form
        ref={form}
        className="goal-form"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (Object.keys(errors).length === 0) onSave(draft());
          else
            requestAnimationFrame(() =>
              form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
            );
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
    </>
  );
};
