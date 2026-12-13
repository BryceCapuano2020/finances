import { YearStrip } from "../components/YearStrip.tsx";
import { usePeriod } from "../hooks/usePeriod.ts";
import { parseView } from "../lib/dashboardView.ts";
import { periodLabel } from "../lib/periodView.ts";
import { useLocation } from "../router.ts";
import { CashFlowSection } from "./CashFlowScreen.tsx";
import { Hero } from "./dashboard/Hero.tsx";
import { NeedsBanner } from "./dashboard/NeedsBanner.tsx";
import { ViewSwitch } from "./dashboard/ViewSwitch.tsx";

export const Dashboard = () => {
  const { params } = useLocation();
  const view = parseView(params.get("view"));
  const [period] = usePeriod();
  return (
    <div className="dash">
      <YearStrip />
      {view === "cashflow" ? <NeedsBanner /> : null}
      <ViewSwitch view={view} />
      {view === "spending" ? <Hero /> : null}
      {view === "cashflow" ? (
        <>
          <header className="hero-head">
            <h1 tabIndex={-1}>{periodLabel(period)}</h1>
          </header>
          <CashFlowSection />
        </>
      ) : null}
    </div>
  );
};
