import type { IsoMonth } from "@finances/core";
import { type ReactNode, useState } from "react";
import { Sparkline } from "../charts/Sparkline.tsx";
import { useData } from "../data.tsx";
import { categoryTrend } from "../lib/categoryTrend.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { leaveRef } from "../lib/motion.ts";

const Tip = ({ id, name, month }: { id: string; name: string; month: IsoMonth }) => {
  const { snapshot } = useData();
  const values = categoryTrend(coreSnapshot(snapshot), id, month);
  return (
    <span ref={leaveRef} role="tooltip" className="spend-tip trend-tip">
      <span className="spend-tip-date">12 months</span>
      <Sparkline values={values} width={160} height={36} label={`${name} spending, 12 months`} />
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
