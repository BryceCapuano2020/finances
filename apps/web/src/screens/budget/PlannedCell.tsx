import { centsToInput, dollarsToCents } from "../../lib/moneyInput.ts";

export const PlannedCell = ({
  name,
  cents,
  onSave,
}: {
  name: string;
  cents: number;
  onSave: (cents: number) => void;
}) => (
  <input
    key={cents}
    className="cell-input num r"
    inputMode="decimal"
    aria-label={`Budget for ${name}`}
    defaultValue={centsToInput(cents)}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    onBlur={(e) => {
      const next = dollarsToCents(e.target.value);
      if (next === null) e.target.value = centsToInput(cents);
      else if (next !== cents) onSave(next);
    }}
  />
);
