import { categoryAverages, type IsoMonth } from "@finances/core";
import { type CSSProperties, type ReactNode, useState } from "react";
import { Sparkline } from "../charts/Sparkline.tsx";
import { useData } from "../data.tsx";
import { formatDollars } from "../lib/format.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { leaveRef } from "../lib/motion.ts";
import { categoryTrend, hasHistory } from "../lib/trend.ts";

export const TrendTip = ({
  values,
  avgMonthCents,
  label,
  style,
}: {
  values: number[];
  avgMonthCents: number | undefined;
  label: string;
  style?: CSSProperties;
}) =>
  !hasHistory(values) || avgMonthCents === 0 ? null : (
    <span ref={leaveRef} role="tooltip" className="spend-tip trend-tip" style={style}>
      <span className="spend-tip-date">12 months</span>
      <Sparkline values={values} width={160} height={36} label={label} />
      {avgMonthCents === undefined ? null : (
        <span className="trend-avg">
          <span className="spend-tip-date">Avg month</span>
          <b className="num">{formatDollars(avgMonthCents)}</b>
        </span>
      )}
    </span>
  );

const Tip = ({ id, name, month }: { id: string; name: string; month: IsoMonth }) => {
  const { snapshot, today } = useData();
  const core = coreSnapshot(snapshot);
  const avg = categoryAverages(core, month, today).find((a) => a.categoryId === id)?.avgMonthCents;
  return (
    <TrendTip
      values={categoryTrend(core, id, month)}
      avgMonthCents={avg}
      label={`${name} spending, 12 months`}
    />
  );
};

export const CategoryTrend = ({
  id,
  name,
  month,
  children,
}: {
  id: string;
  name: string;
  month: IsoMonth;
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: shows the trend while the pointer or focus is on the name
    <span
      className="trend-host"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open ? <Tip id={id} name={name} month={month} /> : null}
    </span>
  );
};
