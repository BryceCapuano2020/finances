import type { ReactNode } from "react";
import { action } from "../../telemetry/action.ts";
import { CheckMark } from "./CheckMark.tsx";

export interface Toggle {
  label: string;
  on: boolean;
  set: (on: boolean) => unknown;
}

export const PanelToggles = ({ toggles, end }: { toggles: Toggle[]; end: ReactNode }) => (
  <div className="panel-toggles">
    {toggles.map(({ label, on, set }) => (
      <button
        key={label}
        type="button"
        className={`check-btn ${on ? "on" : ""}`}
        aria-pressed={on}
        onClick={() => set(!on)}
        {...action("transactions.edit-field")}
      >
        <CheckMark on={on} />
        {label}
      </button>
    ))}
    {end}
  </div>
);
