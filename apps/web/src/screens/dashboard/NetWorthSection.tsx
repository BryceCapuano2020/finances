import { formatDollars } from "@finances/core";
import { NetWorthChart } from "../../components/NetWorthChart.tsx";
import { Tile } from "../../components/ui.tsx";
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
        <Tile
          label="Net worth"
          value={formatDollars(currentNetWorth(points, snapshot.accounts, today))}
          sub={`${signed(delta)} ${TREND_DAYS}d`}
          tone={delta >= 0 ? "pos" : "neg"}
        />
      </div>
      <NetWorthChart />
      <InvestmentSection />
    </>
  );
};
