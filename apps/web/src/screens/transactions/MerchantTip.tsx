import type { ReactNode } from "react";
import { TrendTip } from "../../components/CategoryTrend.tsx";
import { useData } from "../../data.tsx";
import { merchantTrend } from "../../lib/trend.ts";
import { type TipSpot, useMerchantTip } from "./useMerchantTip.ts";

const MerchantTip = ({ spot }: { spot: TipSpot }) => {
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

export const TipCard = ({ inert, children }: { inert: boolean; children: ReactNode }) => {
  const tip = useMerchantTip();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: delegated hover and focus for the merchant trend
    <div className="card" inert={inert} {...tip.handlers}>
      {children}
      {tip.spot ? <MerchantTip spot={tip.spot} /> : null}
    </div>
  );
};
