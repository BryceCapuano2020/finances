import { monthOf } from "@finances/core";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { agoLabel, monthLabel } from "../lib/dates.ts";
import { reviewCount } from "../lib/groupByDay.ts";
import { latestSyncAt } from "../lib/syncStatus.ts";
import { FlexCard } from "./dashboard/FlexCard.tsx";
import { InsightsCard } from "./dashboard/InsightsCard.tsx";
import { NetWorthCard } from "./dashboard/NetWorthCard.tsx";
import { ProposalsCard } from "./dashboard/ProposalsCard.tsx";
import { RecentTransactions } from "./dashboard/RecentTransactions.tsx";
import { Tiles } from "./dashboard/Tiles.tsx";
import { UpcomingCard } from "./dashboard/UpcomingCard.tsx";

export const Dashboard = () => {
  const { snapshot, syncs, today, nowMs } = useData();
  const synced = latestSyncAt(syncs);
  return (
    <>
      <PageHead title={monthLabel(monthOf(today))}>
        {synced ? <span className="muted small">Synced {agoLabel(synced, nowMs)}</span> : null}
        <a className="btn primary" href="#/transactions">
          Review {reviewCount(snapshot.transactions)}
        </a>
      </PageHead>
      <Tiles />
      <div className="split">
        <div className="col">
          <NetWorthCard />
          <RecentTransactions />
          <FlexCard />
        </div>
        <div className="col">
          <InsightsCard />
          <ProposalsCard />
          <UpcomingCard />
        </div>
      </div>
    </>
  );
};
