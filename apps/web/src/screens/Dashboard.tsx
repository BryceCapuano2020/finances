import { monthOf } from "@finances/core";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { monthLabel } from "../lib/dates.ts";
import { BudgetSummary } from "./dashboard/BudgetSummary.tsx";
import { InsightsRail } from "./dashboard/InsightsRail.tsx";
import { NeedsYou } from "./dashboard/NeedsYou.tsx";
import { NetWorthSection } from "./dashboard/NetWorthSection.tsx";
import { PaceHeadline } from "./dashboard/PaceHeadline.tsx";
import { RecentTransactions } from "./dashboard/RecentTransactions.tsx";

export const Dashboard = () => {
  const { today } = useData();
  return (
    <div className="dash">
      <div className="dash-main">
        <PageHead title={monthLabel(monthOf(today))} />
        <PaceHeadline />
        <BudgetSummary />
        <RecentTransactions />
        <NetWorthSection />
      </div>
      <aside className="dash-rail" aria-label="Right now">
        <NeedsYou />
        <InsightsRail />
      </aside>
    </div>
  );
};
