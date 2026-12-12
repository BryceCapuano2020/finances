import { formatDollars } from "@finances/core";
import { NetWorthChart } from "../../components/NetWorthChart.tsx";
import { Stat } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { signed } from "../../lib/format.ts";
import { changeOver, currentNetWorth, netWorthSeries } from "../../lib/networth.ts";
import { InvestmentSection } from "../investments/InvestmentSection.tsx";

const TREND_DAYS = 30;

export const NetWorthSection = () => {
  const { snapshot, netWorth: points, today } = useData();
  const series = netWorthSeries(points, snapshot.accounts, today);
  const delta = changeOver(series, today, TREND_DAYS);
  return (
    <>
      <div className="tiles one">
        <Stat
          label="Net worth"
          value={formatDollars(currentNetWorth(points, snapshot.accounts, today))}
          delta={`${signed(delta)} ${TREND_DAYS}d`}
          deltaTone={delta >= 0 ? "pos" : "neutral"}
        />
      </div>
      <NetWorthChart />
      <InvestmentSection />
    </>
  );
};
