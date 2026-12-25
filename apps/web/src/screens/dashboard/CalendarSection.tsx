import {
  type CalendarDayView,
  type IsoDate,
  type Period,
  periodContains,
  periodOf,
} from "@finances/core";
import {
  calendarDayData,
  calendarDays,
  datesOf,
  dayLabel,
  MAX_BILL_ICONS,
  transferDays,
  WEEKDAYS,
} from "@finances/views/overview/calendar";
import { dayHolds } from "@finances/views/overview/day";
import { ArrowLeftRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { mondayRow } from "../../lib/dates.ts";
import { formatDollars, formatNet, shownFormat } from "../../lib/format.ts";
import { coreSnapshot } from "../../lib/merchant.ts";
import { readLocation, setParams, useParam } from "../../router.ts";
import { TxDrawer } from "../cashflow/TxDrawer.tsx";
import { DayList } from "./DayList.tsx";
import { Recent } from "./Recent.tsx";

const HEADROOM = 120;
const STACKED = "(max-width: 1099px)";
const WEEK = 7;
const GRID_CELLS = WEEK * 6;
const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -WEEK,
  ArrowDown: WEEK,
};

const monthGrid = (days: CalendarDayView[]): (CalendarDayView | string)[] => {
  const cells: (CalendarDayView | string)[] = Array.from(
    { length: mondayRow(days[0]?.date ?? "") },
    (_, i) => `lead-${i}`,
  );
  cells.push(...days);
  for (let i = 0; cells.length < GRID_CELLS; i += 1) cells.push(`tail-${i}`);
  return cells;
};

let restoreFocus: IsoDate | null = null;

export const CalendarSection = ({ lower }: { lower: ReactNode }) => {
  const [period] = usePeriod();
  return (
    <Calendar
      key={period.kind === "month" ? period.start : period.kind}
      period={period}
      lower={lower}
    />
  );
};

const Calendar = ({ period, lower }: { period: Period; lower: ReactNode }) => {
  const { snapshot, today } = useData();
  const [, setPeriod] = usePeriod();
  const core = coreSnapshot(snapshot);
  const money = shownFormat();
  const monthly = period.kind === "month";
  const { monthDays, days, firstDate, lastDate } = calendarDays(core, period, today, money);
  const dayParam = useParam("day");
  const selected = monthly ? (monthDays.find((d) => d.date === dayParam)?.date ?? null) : null;
  const setSelected = (date: IsoDate | null) => {
    const next = new URLSearchParams(readLocation().params);
    if (date) next.set("day", date);
    else next.delete("day");
    setParams(next, "replace");
  };
  useEffect(() => {
    if (dayParam && !selected) setSelected(null);
  });
  const [cursor, setCursor] = useState<IsoDate | null>(null);
  const [openTx, setOpenTx] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const pending = useRef<IsoDate | null>(null);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));

  useEffect(() => {
    if (!restoreFocus) return;
    grid.current?.querySelector<HTMLElement>(`[data-date="${restoreFocus}"]`)?.focus();
    restoreFocus = null;
  }, []);

  useEffect(() => {
    if (!pending.current) return;
    grid.current?.querySelector<HTMLElement>(`[data-date="${pending.current}"]`)?.focus();
    pending.current = null;
  });

  const selectedIn = (date: IsoDate): boolean =>
    monthly ? date === selected : periodContains(period, date);
  const first = monthly
    ? (selected ?? days.find((d) => d.isToday)?.date ?? firstDate)
    : period.start;
  const stop = cursor && days.some((d) => d.date === cursor) ? cursor : first;
  const tabStop = days.some((d) => d.date === stop) ? stop : days[0]?.date;

  useEffect(() => {
    if (!selected || !window.matchMedia(STACKED).matches) return;
    const list = document.querySelector<HTMLElement>(".day-list");
    const box = list?.getBoundingClientRect();
    if (box && (box.top < 0 || box.top > window.innerHeight - HEADROOM))
      list?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [selected]);

  const choose = (date: IsoDate) => {
    if (monthly) return setSelected(selected === date ? null : date);
    restoreFocus = date;
    setPeriod(periodOf(period.kind, date));
  };

  const onKey = (e: React.KeyboardEvent, date: IsoDate) => {
    const by = STEPS[e.key];
    if (by === undefined) return;
    e.preventDefault();
    const index = days.findIndex((d) => d.date === date);
    const next = days[index + by]?.date;
    if (!next) return;
    pending.current = next;
    setCursor(next);
    if (monthly) setSelected(next);
  };

  const hasTransfers = transferDays(
    core,
    days[0]?.date ?? firstDate,
    days.at(-1)?.date ?? lastDate,
  );

  const listed = monthly ? (selected ? [selected] : []) : datesOf(period);
  const data = calendarDayData(core, days, listed, firstDate, today, money);

  return (
    <>
      <section className="calendar" aria-label="Calendar">
        <div className="cal-head" aria-hidden="true">
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="cal-grid" ref={grid}>
          {monthGrid(days).map((d) => {
            if (typeof d === "string")
              return <span key={d} className="cal-blank" aria-hidden="true" />;
            const future = d.isFuture && d.bills.length > 0;
            return (
              <button
                key={d.date}
                type="button"
                className={`cal-day shade-${d.shade} ${d.isToday ? "today" : ""} ${d.isFuture ? "future" : ""} ${monthly ? "" : "ranged"}`}
                data-date={d.date}
                aria-pressed={selectedIn(d.date)}
                aria-label={dayLabel(money, d, today)}
                tabIndex={d.date === tabStop ? 0 : -1}
                onClick={() => choose(d.date)}
                onKeyDown={(e) => onKey(e, d.date)}
              >
                <span className="cal-top">
                  <span className="cal-num">{Number(d.date.slice(8))}</span>
                  {d.bills.slice(0, MAX_BILL_ICONS).map((b) => {
                    const c = b.categoryId ? categories.get(b.categoryId) : undefined;
                    return (
                      <span key={`${b.name}-${b.amountCents}`} className="cal-bill">
                        <CategoryIcon name={c?.name ?? b.name} group={c?.group ?? ""} size={14} />
                      </span>
                    );
                  })}
                  {hasTransfers(d.date) ? (
                    <span className="cal-other">
                      <ArrowLeftRight size={14} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  ) : null}
                </span>{" "}
                {d.spentCents > 0 ? (
                  <span className="num cal-amt">{formatDollars(d.spentCents)}</span>
                ) : null}
                {d.spentCents < 0 ? (
                  <span className="num cal-amt pos">{formatNet(d.spentCents)}</span>
                ) : null}
                {future ? (
                  <span className="num cal-amt muted">{formatDollars(d.futureBillCents)}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
      <div className="spend-lower">
        {lower}
        <div className="spend-side-panel">
          {monthly && !selected ? <Recent data={data} onOpenTx={setOpenTx} /> : null}
          {monthly && selected ? (
            <DayList
              today={today}
              date={selected}
              data={data}
              onOpenTx={setOpenTx}
              back={() => {
                pending.current = selected;
                setSelected(null);
              }}
            />
          ) : null}
          {monthly
            ? null
            : listed
                .filter((date) => dayHolds(data, date))
                .map((date) => (
                  <DayList key={date} today={today} date={date} data={data} onOpenTx={setOpenTx} />
                ))}
        </div>
      </div>
      {openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null}
    </>
  );
};
