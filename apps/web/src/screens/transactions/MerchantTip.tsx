import { Sparkline } from "../../charts/Sparkline.tsx";
import { useData } from "../../data.tsx";
import { formatDollars } from "../../lib/format.ts";
import { merchantTrend } from "../../lib/merchantTrend.ts";
import { leaveRef } from "../../lib/motion.ts";
import type { TipSpot } from "./useMerchantTip.ts";

export const MerchantTip = ({ spot }: { spot: TipSpot }) => {
  const { snapshot, today } = useData();
  const { values, avgMonthCents } = merchantTrend(snapshot.transactions, spot.merchant, today);
  return (
    <span
      ref={leaveRef}
      role="tooltip"
      className="spend-tip merchant-tip"
      style={{ top: spot.top, left: spot.left }}
    >
      <span className="spend-tip-date">12 months</span>
      <Sparkline values={values} width={160} height={36} label={`${spot.merchant} spending`} />
      <span className="merchant-tip-avg">
        <span className="spend-tip-date">Avg month</span>
        <b className="num">{formatDollars(avgMonthCents)}</b>
      </span>
    </span>
  );
};
