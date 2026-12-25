import { PREFERENCES, type PreferenceKey, type PreferenceSpec } from "@finances/core";

export type PreferenceValue = boolean | string | number;

import { Segmented } from "../../components/ui.tsx";
import { LastYear } from "../budget/LastYear.tsx";
import { Switch } from "../budget/Switch.tsx";
import { AccentPicker } from "./AccentPicker.tsx";

export const PreferenceControl = ({
  name,
  value,
  onChange,
}: {
  name: PreferenceKey;
  value: PreferenceValue;
  onChange: (next: PreferenceValue) => void;
}) => {
  const spec = PREFERENCES[name] as PreferenceSpec;
  if (name === "accent") return <AccentPicker value={String(value)} onChange={onChange} />;
  if (spec.type === "boolean")
    return (
      <Switch
        label={spec.label}
        name={spec.label}
        checked={value === true}
        onChange={() => onChange(!value)}
      />
    );
  if (spec.type === "enum")
    return name === "compareTo" ? (
      <LastYear />
    ) : (
      <Segmented
        label={spec.label}
        options={spec.values}
        value={String(value)}
        onChange={onChange}
      />
    );
  return (
    <label className="field">
      <span className="label">{spec.label}</span>
      <input
        type="number"
        min={spec.min}
        max={spec.max}
        value={Number(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
};
