import { PREFERENCES } from "@finances/core";
import { ACCENTS } from "@finances/views/accent-colors";

export const AccentPicker = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) => (
  <div className="field">
    <span className="label">{PREFERENCES.accent.label}</span>
    <fieldset className="segmented" style={{ flexWrap: "wrap", rowGap: "var(--s5)" }}>
      <legend className="sr">{PREFERENCES.accent.label}</legend>
      {PREFERENCES.accent.values.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={name === value}
          className={name === value ? "on" : ""}
          onClick={() => onChange(name)}
        >
          <span
            aria-hidden="true"
            style={{
              display: "inline-block",
              width: 10,
              height: 10,
              borderRadius: "50%",
              marginRight: "var(--s1)",
              background: ACCENTS[name][0],
            }}
          />
          {name.charAt(0).toUpperCase() + name.slice(1)}
        </button>
      ))}
    </fieldset>
  </div>
);
