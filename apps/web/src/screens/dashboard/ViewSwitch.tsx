import { type DashboardView, VIEWS } from "../../lib/dashboardView.ts";
import { setParams, useLocation } from "../../router.ts";

export const ViewSwitch = ({ view }: { view: DashboardView }) => {
  const { params } = useLocation();
  const choose = (value: DashboardView) => {
    const next = new URLSearchParams(params);
    if (value === "spending") next.delete("view");
    else next.set("view", value);
    setParams(next, "replace");
  };
  return (
    <fieldset className="view-switch">
      <legend className="sr">View</legend>
      {VIEWS.map((v) => (
        <button
          key={v.value}
          type="button"
          aria-pressed={v.value === view}
          onClick={() => choose(v.value)}
        >
          {v.label}
        </button>
      ))}
    </fieldset>
  );
};
