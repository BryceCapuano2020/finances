import { monthOf } from "@finances/core";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { agoLabel, monthLabel } from "../lib/dates.ts";
import { latestSyncAt } from "../lib/syncStatus.ts";
import { BudgetSummary } from "./dashboard/BudgetSummary.tsx";
import { NeedsYou } from "./dashboard/NeedsYou.tsx";
import { NetWorthSection } from "./dashboard/NetWorthSection.tsx";
import { PaceHeadline } from "./dashboard/PaceHeadline.tsx";
import { RecentTransactions } from "./dashboard/RecentTransactions.tsx";

export const Dashboard = () => {
  const { syncs, today, nowMs } = useData();
  const synced = latestSyncAt(syncs);
  return (
    <div className="one-col">
      <PageHead title={monthLabel(monthOf(today))}>
        {synced ? <span className="muted small">Synced {agoLabel(synced, nowMs)}</span> : null}
      </PageHead>
      <PaceHeadline />
      <NeedsYou />
      <BudgetSummary />
      <RecentTransactions />
      <NetWorthSection />
    </div>
  );
};
