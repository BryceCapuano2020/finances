import { useState } from "react";
import { fullDate } from "../../lib/dates.ts";

export const DateField = ({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (value: string) => void;
  onDone: () => void;
}) => {
  const [editing, setEditing] = useState(false);
  const finish = () => {
    setEditing(false);
    onDone();
  };
  if (!editing)
    return (
      <div className="field">
        <span className="label">Date</span>
        <button
          type="button"
          className="date-shown"
          aria-label={`Date ${fullDate(value)}`}
          onClick={() => setEditing(true)}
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
