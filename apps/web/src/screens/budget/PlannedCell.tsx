import { useState } from "react";
import { centsToInput, dollarsToCents, plannedLabel } from "../../lib/moneyInput.ts";

export const PlannedCell = ({
  name,
  cents,
  onSave,
}: {
  name: string;
  cents: number;
  onSave: (cents: number) => void;
}) => {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      className="cell-input num r"
      inputMode="decimal"
      aria-label={`Budget for ${name}`}
      value={text ?? plannedLabel(cents)}
      onFocus={(e) => {
        setText(centsToInput(cents));
        const input = e.target;
        setTimeout(() => input.select(), 0);
      }}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={() => {
        const next = dollarsToCents(text ?? "");
        if (next !== null && next !== cents) onSave(next);
        setText(null);
      }}
    />
  );
};
