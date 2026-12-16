import { useState } from "react";
import { fullDate } from "../../lib/dates.ts";

export const DateField = ({
  value,
  max,
  onChange,
  onDone,
}: {
  value: string;
  max: string;
  onChange: (value: string) => void;
  onDone: () => void;
}) => {
  const [kept, setKept] = useState<string | null>(null);
  const finish = () => {
    if (kept !== null && (!value || value > max)) onChange(kept);
    setKept(null);
    onDone();
  };
  if (kept === null)
    return (
      <div className="field">
        <span className="label">Date</span>
        <button
          type="button"
          className="date-shown"
          aria-label={`Date ${fullDate(value)}`}
          onClick={() => setKept(value)}
        >
          {fullDate(value)}
        </button>
      </div>
    );
  return (
    <label className="field">
      Date
      <input
        type="date"
        value={value}
        max={max}
        // biome-ignore lint/a11y/noAutofocus: the input appears because the person asked to edit it
        autoFocus
        onChange={(e) => onChange(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
};
