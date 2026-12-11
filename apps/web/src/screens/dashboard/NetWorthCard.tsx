import { formatDollars } from "@finances/core";
import { LineChart } from "../../components/LineChart.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { netWorthSeries } from "../../lib/networth.ts";

export const NetWorthCard = () => {
  const { snapshot, netWorth: points, today } = useData();
  const series = netWorthSeries(points, snapshot.accounts, today);
  return (
    <Card title="Net worth" aside={<a href="#/accounts">Accounts</a>}>
      <LineChart
        lines={[{ name: "Net worth", values: series.map((p) => p.cents), color: "var(--accent)" }]}
        label="Net worth over the past year"
        fill
        format={formatDollars}
      />
    </Card>
  );
};
