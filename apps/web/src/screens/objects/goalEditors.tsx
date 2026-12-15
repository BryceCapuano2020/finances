import { type Account, addMonths, MAX_MONEY_CENTS, monthOf } from "@finances/core";
import { useState } from "react";
import { initialMoney, MoneyInput } from "../../components/MoneyField.tsx";
import { InlineEditor } from "../../components/object/PropertyRow.tsx";
import { monthLabel } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { dollarsToCents } from "../../lib/moneyInput.ts";

interface EditorProps<T> {
  label: string;
  onSave: (value: T) => Promise<unknown>;
  onCancel: () => void;
}

export const TextEditor = ({
  label,
  value,
  onSave,
  onCancel,
}: EditorProps<string> & { value: string }) => {
  const [text, setText] = useState(value);
  const next = text.trim();
  return (
    <InlineEditor
      label={label}
      canSave={next !== "" && next !== value}
      onSave={() => onSave(next)}
      onCancel={onCancel}
    >
      <input
        aria-label={label}
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
      />
    </InlineEditor>
  );
};

export const MoneyEditor = ({
  label,
  cents,
  required = false,
  onSave,
  onCancel,
}: EditorProps<number> & { cents: number; required?: boolean }) => {
  const [text, setText] = useState(initialMoney(cents));
  const next = text.trim() === "" ? 0 : dollarsToCents(text);
  const valid =
    next !== null && next <= MAX_MONEY_CENTS && next !== cents && (!required || next > 0);
  return (
    <InlineEditor
      label={label}
      canSave={valid}
      onSave={() => onSave(next ?? 0)}
      onCancel={onCancel}
    >
      <MoneyInput aria-label={label} value={text} onChange={setText} />
    </InlineEditor>
  );
};

const MONTH_CHOICES = 120;

export const MonthEditor = ({
  label,
  value,
  today,
  onSave,
  onCancel,
}: EditorProps<string> & { value: string; today: string }) => {
  const [month, setMonth] = useState(value);
  const start = monthOf(today);
  const months = Array.from({ length: MONTH_CHOICES }, (_, i) => addMonths(start, i));
  if (value && !months.includes(value)) months.push(value);
  months.sort();
  return (
    <InlineEditor
      label={label}
      canSave={month !== value}
      onSave={() => onSave(month)}
      onCancel={onCancel}
    >
      <select aria-label={label} value={month} onChange={(e) => setMonth(e.target.value)}>
        <option value="">No date</option>
        {months.map((m) => (
          <option key={m} value={m}>
            {monthLabel(m)}
          </option>
        ))}
      </select>
    </InlineEditor>
  );
};

export const AccountsEditor = ({
  accounts,
  linked,
  taken,
  onSave,
  onCancel,
}: Omit<EditorProps<string[]>, "label"> & {
  accounts: Account[];
  linked: string[];
  taken: Map<string, string>;
}) => {
  const [picked, setPicked] = useState(linked);
  const toggle = (id: string) =>
    setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const same = picked.length === linked.length && picked.every((id) => linked.includes(id));
  return (
    <InlineEditor
      label="accounts"
      canSave={!same}
      onSave={() => onSave(picked)}
      onCancel={onCancel}
    >
      <ul className="obj-accounts">
        {accounts.map((a) => {
          const owner = taken.get(a.id);
          return (
            <li key={a.id}>
              <label className="goal-account">
                <input
                  type="checkbox"
                  aria-label={a.name}
                  checked={picked.includes(a.id)}
                  disabled={!!owner && !picked.includes(a.id)}
                  onChange={() => toggle(a.id)}
                />
                <span className="goal-account-name">
                  {a.name}
                  {owner ? <span className="muted small"> {owner}</span> : null}
                </span>
                <span className="num">{formatDollars(a.balanceCents)}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </InlineEditor>
  );
};
