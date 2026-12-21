import { planChange } from "@finances/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { centsToInput, parsePlanned, plannedLabel } from "../../lib/moneyInput.ts";
import { action } from "../../telemetry/action.ts";

export const PlannedCell = ({
  name,
  cents,
  onSave,
  focusOnMount = false,
  blank = false,
}: {
  name: string;
  cents: number;
  onSave: (cents: number) => void;
  focusOnMount?: boolean;
  blank?: boolean;
}) => {
  const [text, setText] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const justOpened = useRef(false);
  const cancelled = useRef(false);
  // Safari collapses the selection on the mouseup that ends the focusing click.
  const keepSelection = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (focusOnMount) input.current?.focus();
  }, [focusOnMount]);

  useLayoutEffect(() => {
    if (text !== null && justOpened.current) {
      justOpened.current = false;
      input.current?.select();
    }
  }, [text]);

  return (
    <span className="plan-edit">
      {error ? (
        <span className="plan-error" role="alert">
          {error}
        </span>
      ) : null}
      <input
        ref={input}
        className={`cell-input cell-editable num r ${error ? "invalid" : ""}`}
        aria-invalid={error !== null}
        {...action("budget.set-planned")}
        inputMode="decimal"
        aria-label={`Budget for ${name}`}
        value={text ?? (blank ? "" : plannedLabel(cents))}
        onMouseDown={(e) => {
          keepSelection.current = document.activeElement !== e.currentTarget;
        }}
        onMouseUp={(e) => {
          if (keepSelection.current) e.preventDefault();
          keepSelection.current = false;
        }}
        onFocus={() => {
          cancelled.current = false;
          justOpened.current = true;
          setText(error ? (text ?? "") : centsToInput(cents));
        }}
        onChange={(e) => {
          setError(null);
          setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (cancelled.current) {
            setError(null);
            setText(null);
            return;
          }
          const parsed = parsePlanned(text ?? "");
          if (!parsed.ok) {
            setError(parsed.error);
            return;
          }
          if (planChange(cents, parsed.cents) !== "none") onSave(parsed.cents);
          setText(null);
        }}
      />
    </span>
  );
};
