import { Fragment, type ReactNode } from "react";
import { action } from "../../telemetry/action.ts";
import { CheckMark } from "./CheckMark.tsx";

export interface Toggle {
  label: string;
  on: boolean;
  set: (on: boolean) => unknown;
}

export const PanelToggles = ({ toggles, rowEnd }: { toggles: Toggle[]; rowEnd: ReactNode }) => (
  <div className="panel-toggles">
    {toggles.flatMap(({ label, on, set }, index) => [
      index === 2 ? <Fragment key="row-end">{rowEnd}</Fragment> : null,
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
      </button>,
    ])}
    {toggles.length > 2 ? null : rowEnd}
  </div>
);
