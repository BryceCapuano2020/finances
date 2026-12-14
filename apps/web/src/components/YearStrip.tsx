import {
  type IsoDate,
  type Period,
  type PeriodKind,
  periodOf,
  shiftPeriod,
  stepAllowed,
  yearStrip,
} from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "../data.tsx";
import { usePeriod, usePeriodLimits } from "../hooks/usePeriod.ts";
import { longDay, monthName } from "../lib/dates.ts";
import { formatNet } from "../lib/format.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { monthOnly, PERIOD_KINDS, periodLabel, withKind } from "../lib/periodView.ts";
import { stripDisabled, stripLayout, stripYear } from "../lib/stripLayout.ts";
import { StripGrid } from "./StripGrid.tsx";

const LEGEND = [0, 1, 2, 3, 4];
const KIND_LABELS = { day: "Day", week: "Week", month: "Month", year: "Year" };

export const YearStrip = ({ kinds = PERIOD_KINDS }: { kinds?: readonly PeriodKind[] }) => {
  const { snapshot, today } = useData();
  const [picked, setPeriod] = usePeriod();
  const limits = usePeriodLimits();
  const monthly = kinds.length === 1 && kinds[0] === "month";
  const period = monthly ? monthOnly(picked, today) : picked;
  const [shown, setShown] = useState(() => stripYear(period, Number(period.start.slice(0, 4))));
  const year = stripYear(period, shown);
  if (year !== shown) setShown(year);
  const days = useMemo(
    () => yearStrip(coreSnapshot(snapshot), year, today),
    [snapshot, year, today],
  );
  const layout = useMemo(() => stripLayout(days), [days]);
  const scroller = useRef<HTMLDivElement>(null);
  const total = days.reduce((sum, d) => sum + d.spentCents, 0);
  const spent = new Map(days.map((d) => [d.date, d.spentCents]));

  const anchorCol = layout.cells.find((c) => c.day.date === today)?.col ?? layout.columns - 1;

  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollLeft = (anchorCol / layout.columns) * box.scrollWidth - box.clientWidth / 2;
  }, [anchorCol, layout.columns]);

  const step = (steps: number) => {
    if (stepAllowed(period, steps, limits)) setPeriod(shiftPeriod(period, steps));
  };
  const periodAt = (date: IsoDate): Period => periodOf(monthly ? "month" : period.kind, date);

  return (
    <section className="strip" aria-label="Year strip">
      <header className="strip-head">
        <div className="strip-total">
          <h2 className="strip-year">{year}</h2>
          <div className="hero-fig">
            <div className="label">Year total</div>
            <div className="num value">{formatNet(total)}</div>
          </div>
        </div>
        <div className="strip-legend" aria-hidden="true">
          <span>Less</span>
          {LEGEND.map((shade) => (
            <span key={shade} className={`swatch shade-${shade}`} />
          ))}
          <span>More</span>
        </div>
        <div className="strip-controls">
          <button
            type="button"
            className="btn ghost"
            aria-label="Previous period"
            aria-disabled={!stepAllowed(period, -1, limits)}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <fieldset className="segmented">
            <legend className="sr">Period</legend>
            {kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                className={kind === period.kind ? "on" : ""}
                aria-pressed={kind === period.kind}
                onClick={() => setPeriod(withKind(period, kind, today))}
              >
                {KIND_LABELS[kind]}
              </button>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn ghost"
            aria-label="Next period"
            aria-disabled={!stepAllowed(period, 1, limits)}
            onClick={() => step(1)}
          >
            <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="strip-scroll" ref={scroller}>
        <div className="strip-inner" style={{ "--cols": layout.columns } as React.CSSProperties}>
          <div className="strip-months">
            {layout.monthStarts.map(({ month, col }) => (
              <button
                key={month}
                type="button"
                className="strip-month"
                disabled={`${month}-31` < limits.first || `${month}-01` > limits.last}
                style={{ left: `${(col / layout.columns) * 100}%` }}
                onClick={() => setPeriod(periodOf("month", `${month}-01`))}
              >
                {monthName(month).slice(0, 3)}
              </button>
            ))}
          </div>
          <StripGrid
            layout={layout}
            label={`Spending by day in ${year}`}
            info={{
              disabled: (date) => stripDisabled(date, limits),
              label: (date) => `${longDay(date)}, ${formatNet(spent.get(date) ?? 0)}`,
              periodAt,
              select: (date) => setPeriod(periodAt(date)),
              tip: (date) => {
                const hovered = periodAt(date);
                return hovered.kind === "day"
                  ? `${longDay(date)}, ${formatNet(spent.get(date) ?? 0)}`
                  : periodLabel(hovered);
              },
              selected: period,
              today,
            }}
          />
        </div>
      </div>
    </section>
  );
};
