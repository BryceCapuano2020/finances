import { YearStrip } from "../components/YearStrip.tsx";
import { parseView } from "../lib/dashboardView.ts";
import { useLocation } from "../router.ts";
import { CashFlowSection } from "./CashFlowScreen.tsx";
import { Hero } from "./dashboard/Hero.tsx";
import { NeedsBanner } from "./dashboard/NeedsBanner.tsx";
import { NetWorthSection } from "./dashboard/NetWorthSection.tsx";
import { ViewSwitch } from "./dashboard/ViewSwitch.tsx";

export const Dashboard = () => {
  const { params } = useLocation();
  const view = parseView(params.get("view"));
  return (
    <div className="dash">
      <NeedsBanner />
      <ViewSwitch view={view} />
      {view === "spending" ? (
        <>
          <YearStrip />
          <Hero />
        </>
      ) : null}
      {view === "networth" ? (
        <>
          <h1 className="sr">Net worth</h1>
          <NetWorthSection />
        </>
      ) : null}
      {view === "cashflow" ? (
        <>
          <h1 className="sr">Cash flow</h1>
          <CashFlowSection />
        </>
      ) : null}
    </div>
  );
};
