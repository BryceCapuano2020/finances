import { useEffect, useRef, useState } from "react";
import { isRealIsoDate } from "../lib/datePresets.ts";
import { dateInputLabel } from "../lib/dates.ts";

export const DateField = ({
  label,
  value,
  onChange,
  clearable = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  clearable?: boolean;
}) => {
  const [text, setText] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const [editing, setEditing] = useState(false);
  const done = useRef(false);
  useEffect(() => {
    setText(value);
    setInvalid(false);
  }, [value]);
  const commit = () => {
    const entered = text.trim();
    if (clearable && entered === "") {
      setInvalid(false);
      if (value !== "") onChange("");
    } else if (isRealIsoDate(entered)) {
      setInvalid(false);
      if (entered !== value) onChange(entered);
    } else if (entered !== value) {
      setInvalid(true);
      setText(value);
    }
  };
  return (
    <input
      className={`cell-input date-field ${invalid ? "invalid" : ""}`}
      aria-label={label}
      aria-invalid={invalid}
      inputMode="numeric"
      placeholder="YYYY-MM-DD"
      value={editing || !isRealIsoDate(value) ? text : dateInputLabel(value)}
      onFocus={() => {
        done.current = false;
        setEditing(true);
        setText(value);
      }}
      onChange={(e) => {
        setText(e.target.value);
        setInvalid(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
          done.current = true;
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          setText(value);
          setInvalid(false);
          done.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setEditing(false);
        if (done.current) done.current = false;
        else commit();
      }}
    />
  );
};
