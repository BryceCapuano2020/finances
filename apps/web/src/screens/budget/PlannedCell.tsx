import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { centsToInput, dollarsToCents, plannedLabel } from "../../lib/moneyInput.ts";

export const PlannedCell = ({
  name,
  cents,
  onSave,
  focusOnMount = false,
}: {
  name: string;
  cents: number;
  onSave: (cents: number) => void;
  focusOnMount?: boolean;
}) => {
  const [text, setText] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const justOpened = useRef(false);
  const cancelled = useRef(false);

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
      className="cell-input num r"
      inputMode="decimal"
      aria-label={`Budget for ${name}`}
      value={text ?? plannedLabel(cents)}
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
        const next = dollarsToCents(text ?? "");
        if (!cancelled.current && next !== null && next !== cents) onSave(next);
        setText(null);
      }}
    />
  );
};
