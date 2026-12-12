import { useEffect, useState } from "react";
import { dateInputLabel } from "../lib/dates.ts";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const DateField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => {
  const [text, setText] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => setText(value), [value]);
  return (
    <input
      className={`cell-input date-field ${invalid ? "invalid" : ""}`}
      aria-label={label}
      aria-invalid={invalid}
      inputMode="numeric"
      placeholder="YYYY-MM-DD"
      value={editing || !ISO.test(value) ? text : dateInputLabel(value)}
      onFocus={() => {
        setEditing(true);
        setText(value);
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        setEditing(false);
        if (ISO.test(text) && !Number.isNaN(Date.parse(text))) {
          setInvalid(false);
          if (text !== value) onChange(text);
        } else {
          setInvalid(true);
          setText(value);
        }
      }}
    />
  );
};
