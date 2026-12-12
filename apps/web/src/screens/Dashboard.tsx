import { BudgetSummary } from "./dashboard/BudgetSummary.tsx";
import { Hero } from "./dashboard/Hero.tsx";
import { InsightsRail } from "./dashboard/InsightsRail.tsx";
import { NeedsYou } from "./dashboard/NeedsYou.tsx";
import { NetWorthSection } from "./dashboard/NetWorthSection.tsx";
import { RecentTransactions } from "./dashboard/RecentTransactions.tsx";

export const Dashboard = () => {
  return (
    <div className="dash">
      <div className="dash-main">
        <Hero />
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
