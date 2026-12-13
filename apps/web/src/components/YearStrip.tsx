import {
  formatDollars,
  type IsoDate,
  periodContains,
  periodOf,
  type Shade,
  shiftPeriod,
  stepAllowed,
  yearStrip,
} from "@finances/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { HeatCells } from "../charts/HeatCells.tsx";
import { useData } from "../data.tsx";
import { usePeriod, usePeriodLimits } from "../hooks/usePeriod.ts";
import { longDay, monthName } from "../lib/dates.ts";
import { coreSnapshot } from "../lib/merchant.ts";
import { PERIOD_KINDS, withKind } from "../lib/periodView.ts";
import { stripLayout } from "../lib/stripLayout.ts";

const LEGEND: Shade[] = [1, 2, 3, 4];
const KIND_LABELS = { day: "Day", week: "Week", month: "Month", year: "Year" };

export const YearStrip = () => {
  const { snapshot, today } = useData();
  const [period, setPeriod] = usePeriod();
  const limits = usePeriodLimits();
  const year = Number(period.start.slice(0, 4));
  const days = useMemo(
    () => yearStrip(coreSnapshot(snapshot), year, today),
    [snapshot, year, today],
  );
  const layout = useMemo(() => stripLayout(days), [days]);
  const scroller = useRef<HTMLDivElement>(null);
  const total = days.reduce((sum, d) => sum + d.spentCents, 0);

  const anchorCol = layout.cells.find((c) => c.day.date === today)?.col ?? layout.columns - 1;

  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollLeft = (anchorCol / layout.columns) * box.scrollWidth - box.clientWidth / 2;
  }, [anchorCol, layout.columns]);

  const pick = (kind: "day" | "week" | "month", date: IsoDate) => () =>
    setPeriod(periodOf(kind, date));

  return (
    <section className="strip" aria-label="Year strip">
      <header className="strip-head">
        <h2 className="strip-year">
          {year}
          <span className="num muted">{formatDollars(total)}</span>
        </h2>
        <div className="strip-controls">
          <button
            type="button"
            className="btn ghost"
            aria-label="Previous period"
            disabled={!stepAllowed(period, -1, limits)}
            onClick={() => setPeriod(shiftPeriod(period, -1))}
          >
            <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <fieldset className="segmented">
            <legend className="sr">Period</legend>
            {PERIOD_KINDS.map((kind) => (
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
            disabled={!stepAllowed(period, 1, limits)}
            onClick={() => setPeriod(shiftPeriod(period, 1))}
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
                onClick={pick("month", `${month}-01`)}
              >
                {monthName(month).slice(0, 3)}
              </button>
            ))}
          </div>
          <HeatCells
            label={`Spending by day in ${year}`}
            cells={layout.cells.map(({ col, row, day }) => ({
              col,
              row,
              shade: day.shade,
              muted: day.future,
              today: day.date === today,
              selected: periodContains(period, day.date),
              label: `${longDay(day.date)}, ${formatDollars(day.spentCents)}`,
              onSelect: pick("day", day.date),
            }))}
            columns={layout.columnDates.map((date, col) => ({
              col,
              label: `Week of ${longDay(date)}`,
              onSelect: pick("week", date),
            }))}
          />
        </div>
      </div>
      <div className="strip-legend" aria-hidden="true">
        <span>Less</span>
        {LEGEND.map((shade) => (
          <span key={shade} className={`swatch shade-${shade}`} />
        ))}
        <span>More</span>
      </div>
    </section>
  );
};
