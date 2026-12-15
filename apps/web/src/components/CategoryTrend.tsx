import { categoryAverages, type IsoMonth } from "@finances/core";
import { type ReactNode, useState } from "react";
import { Sparkline } from "../charts/Sparkline.tsx";
import { useData } from "../data.tsx";
import { categoryTrend } from "../lib/categoryTrend.ts";
import { formatDollars } from "../lib/format.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { leaveRef } from "../lib/motion.ts";

const Tip = ({ id, name, month }: { id: string; name: string; month: IsoMonth }) => {
  const { snapshot, today } = useData();
  const core = coreSnapshot(snapshot);
  const values = categoryTrend(core, id, month);
  const avg = categoryAverages(core, month, today).find((a) => a.categoryId === id)?.avgMonthCents;
  return (
    <span ref={leaveRef} role="tooltip" className="spend-tip trend-tip">
      <span className="spend-tip-date">12 months</span>
      <Sparkline values={values} width={160} height={36} label={`${name} spending, 12 months`} />
      {avg === undefined ? null : (
        <span className="trend-avg">
          <span className="spend-tip-date">Avg month</span>
          <b className="num">{formatDollars(avg)}</b>
        </span>
      )}
    </span>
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
