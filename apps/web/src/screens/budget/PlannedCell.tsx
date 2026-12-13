import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { centsToInput, dollarsToCents, parsePlanned, plannedLabel } from "../../lib/moneyInput.ts";

const INVALID_MS = 1200;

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
  const [invalid, setInvalid] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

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
    <input
      ref={input}
      className={`cell-input num r ${invalid ? "invalid" : ""}`}
      aria-invalid={invalid}
      inputMode="decimal"
      aria-label={`Budget for ${name}`}
      value={text ?? (blank ? "" : plannedLabel(cents))}
      onFocus={() => {
        cancelled.current = false;
        justOpened.current = true;
        setText(centsToInput(cents));
      }}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const parsed = parsePlanned(text ?? "");
        const capped = parsed.ok && dollarsToCents(text ?? "") !== parsed.cents;
        if (!cancelled.current && (!parsed.ok || capped)) {
          setInvalid(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setInvalid(false), INVALID_MS);
        }
        if (!cancelled.current && parsed.ok && !capped && parsed.cents !== cents)
          onSave(parsed.cents);
        setText(null);
      }}
    />
  );
};
