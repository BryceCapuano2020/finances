import { PeriodControls } from "../components/PeriodControls.tsx";
import { usePeriod } from "../hooks/usePeriod.ts";
import { parseView } from "../lib/dashboardView.ts";
import { periodLabel } from "../lib/periodView.ts";
import { useLocation } from "../router.ts";
import { CashFlowSection } from "./CashFlowScreen.tsx";
import { Hero } from "./dashboard/Hero.tsx";
import { ViewSwitch } from "./dashboard/ViewSwitch.tsx";
import { YearSection } from "./dashboard/YearSection.tsx";

export const Dashboard = () => {
  const { params } = useLocation();
  const view = parseView(params.get("view"));
  const [period] = usePeriod();
  return (
    <div className="dash">
      <div className="dash-bar">
        <ViewSwitch view={view} />
        <PeriodControls />
      </div>
      <div className="dash-body swap" key={`${view}:${period.kind}:${period.start}`}>
        {view === "spending" ? (
          <>
            <Hero />
            <YearSection />
          </>
        ) : null}
        {view === "cashflow" ? (
          <>
            <header className="hero-head">
              <h1 tabIndex={-1}>{periodLabel(period)}</h1>
            </header>
            <CashFlowSection />
          </>
        ) : null}
      </div>
    </div>
  );
};
