import { useEffect, useState } from "react";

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
  useEffect(() => setText(value), [value]);
  return (
    <input
      className={`cell-input date-field ${invalid ? "invalid" : ""}`}
      aria-label={label}
      aria-invalid={invalid}
      inputMode="numeric"
      placeholder="YYYY-MM-DD"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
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
