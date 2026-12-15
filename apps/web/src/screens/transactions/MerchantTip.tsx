import { TrendTip } from "../../components/CategoryTrend.tsx";
import { useData } from "../../data.tsx";
import { merchantTrend } from "../../lib/trend.ts";
import type { TipSpot } from "./useMerchantTip.ts";

export const MerchantTip = ({ spot }: { spot: TipSpot }) => {
  const { snapshot, today } = useData();
  const { values, avgMonthCents } = merchantTrend(snapshot.transactions, spot.key, today);
  return (
    <TrendTip
      values={values}
      avgMonthCents={avgMonthCents}
      label={`${spot.key} spending, 12 months`}
      style={{ position: "fixed", top: spot.top, left: spot.left }}
    />
  );
};
