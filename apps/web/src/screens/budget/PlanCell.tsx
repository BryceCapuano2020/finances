import { formatDollars } from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { centsToInput, dollarsToCents, parsePlanned } from "../../lib/moneyInput.ts";

export const PlanCell = ({
  name,
  cents,
  readOnly = false,
  onSave,
}: {
  name: string;
  cents: number;
  readOnly?: boolean;
  onSave: (cents: number) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);
  const refocus = useRef(false);

  useEffect(() => {
    if (open) {
      finished.current = false;
      input.current?.select();
    } else if (refocus.current) {
      refocus.current = false;
      setTimeout(() => trigger.current?.focus());
    }
  }, [open]);

  const close = (focusAfter: boolean) => {
    finished.current = true;
    refocus.current = focusAfter;
    setInvalid(false);
    setOpen(false);
  };

  const commit = (focusAfter: boolean) => {
    if (finished.current) return;
    const text = input.current?.value.trim() ?? "";
    const parsed = text === "" ? { ok: true as const, cents: 0 } : parsePlanned(text);
    if (!parsed.ok || (text !== "" && dollarsToCents(text) !== parsed.cents)) {
      if (focusAfter) setInvalid(true);
      else close(false);
      return;
    }
    if (parsed.cents !== cents) onSave(parsed.cents);
    close(focusAfter);
  };

  if (readOnly) return <span className="plan-static num">{formatDollars(cents)}</span>;

  if (open) {
    return (
      <input
        ref={input}
        className={`plan-input num r ${invalid ? "invalid" : ""}`}
        aria-label={`Plan for ${name}`}
        aria-invalid={invalid}
        inputMode="decimal"
        defaultValue={cents > 0 ? centsToInput(cents) : ""}
        onChange={() => setInvalid(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(true);
          if (e.key === "Escape") close(true);
        }}
        onBlur={() => commit(false)}
      />
    );
  }

  return (
    <button
      ref={trigger}
      type="button"
      className={cents > 0 ? "plan-value num" : "plan-set"}
      aria-label={cents > 0 ? `Edit plan for ${name}` : `Set plan for ${name}`}
      onClick={() => setOpen(true)}
    >
      {cents > 0 ? formatDollars(cents) : "Set"}
    </button>
  );
};
