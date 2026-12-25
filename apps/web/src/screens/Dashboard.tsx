import { needsHistory } from "@finances/core";
import { History, HistoryWait } from "../components/History.tsx";
import { PeriodKinds, PeriodStepper } from "../components/PeriodControls.tsx";
import { useData } from "../data.tsx";
import { usePeriod } from "../hooks/usePeriod.ts";
import { parseView } from "../lib/dashboardView.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { periodLabel } from "../lib/periodView.ts";
import { useParam } from "../router.ts";
import { CashFlowSection } from "./CashFlowScreen.tsx";
import { Hero } from "./dashboard/Hero.tsx";
import { ViewSwitch } from "./dashboard/ViewSwitch.tsx";
import { YearSection } from "./dashboard/YearSection.tsx";

export const Dashboard = () => {
  const view = parseView(useParam("view"));
  const [period] = usePeriod();
  const { snapshot, today } = useData();
  return (
    <div className="dash">
      <div className="dash-bar">
        <ViewSwitch view={view} />
        <PeriodStepper title={periodLabel(period)} />
        <PeriodKinds />
      </div>
      <History
        wanted={needsHistory(coreSnapshot(snapshot), period, today)}
        waiting={(retry) => <HistoryWait retry={retry} />}
      >
        <div className="dash-body swap" key={`${view}:${period.kind}:${period.start}`}>
          {view === "spending" ? (
            <>
              <Hero />
              <YearSection />
            </>
          ) : null}
          {view === "cashflow" ? <CashFlowSection /> : null}
        </div>
      </History>
    </div>
  );
};
