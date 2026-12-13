import { useId, useLayoutEffect, useRef } from "react";
import { caretFor, groupMoney, plannedLabel } from "../lib/moneyInput.ts";

export const MoneyInput = ({
  value,
  onChange,
  ...rest
}: {
  value: string;
  onChange: (text: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) => {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current !== null) ref.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });
  return (
    <input
      {...rest}
      ref={ref}
      inputMode="decimal"
      value={value}
      onKeyDown={(e) => {
        const el = e.currentTarget;
        const at = el.selectionStart ?? 0;
        if (el.selectionEnd !== at) return;
        const stepBack = e.key === "Backspace" && value[at - 1] === ",";
        const stepOn = e.key === "Delete" && value[at] === ",";
        if (!stepBack && !stepOn) return;
        e.preventDefault();
        const to = at + (stepBack ? -1 : 1);
        el.setSelectionRange(to, to);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        const before = raw.slice(0, e.target.selectionStart ?? raw.length);
        const next = groupMoney(raw);
        caret.current = caretFor(next, before.replace(/[^\d.]/g, "").length);
        onChange(next);
      }}
    />
  );
};

export const MoneyField = ({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  error?: string | undefined;
}) => {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <MoneyInput
        id={id}
        value={value}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
      />
      {error ? <span className="field-error">{error}</span> : null}
    </div>
  );
};

export const initialMoney = (cents: number | undefined): string =>
  cents === undefined ? "" : plannedLabel(cents);
