import { groupMoney, plannedLabel } from "../lib/moneyInput.ts";

export const MoneyField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) => (
  <label className="field">
    {label}
    <input
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(groupMoney(e.target.value))}
    />
  </label>
);

export const initialMoney = (cents: number | undefined): string =>
  cents === undefined ? "" : plannedLabel(cents);
