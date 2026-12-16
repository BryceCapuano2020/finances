import { action } from "../../telemetry/action.ts";
import { CheckMark } from "./CheckMark.tsx";

export interface Toggle {
  label: string;
  on: boolean;
  set: (on: boolean) => unknown;
}

export const PanelToggles = ({ toggles }: { toggles: Toggle[] }) => (
  <div className="panel-toggles" {...action("transactions.edit-field")}>
    {toggles.map(({ label, on, set }) => (
      <button
        key={label}
        type="button"
        className={`check-btn ${on ? "on" : ""}`}
        aria-pressed={on}
        onClick={() => set(!on)}
      >
        <CheckMark on={on} />
        {label}
      </button>
    ))}
  </div>
);
