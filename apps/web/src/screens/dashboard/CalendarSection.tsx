import {
  addDays,
  type CalendarBill,
  type CalendarDayView,
  calendarView,
  type IsoDate,
  monthOf,
  type Period,
  periodContains,
  periodOf,
  spendingRowsIn,
} from "@finances/core";
import { ArrowLeftRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { longDay, mondayRow } from "../../lib/dates.ts";
import { formatDollars, formatNet, viewOptions } from "../../lib/format.ts";
import { groupByDay, otherInRange, splitOther } from "../../lib/groupByDay.ts";
import { brandTransactions, coreSnapshot } from "../../lib/merchant.ts";
import { budgetMonth } from "../../lib/periodView.ts";
import { setParams, useLocation } from "../../router.ts";
import { TxDrawer } from "../cashflow/TxDrawer.tsx";
import { type DayData, DayList, dayHolds } from "./DayList.tsx";
import { Recent } from "./Recent.tsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEK = 7;
const HEADROOM = 120;
const STACKED = "(max-width: 1099px)";
const GRID_CELLS = WEEK * 6;
const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -WEEK,
  ArrowDown: WEEK,
};

const dayLabel = (d: CalendarDayView): string => {
  // The label opens with the cell's visible text: the day number, then the amount it shows.
  const spent =
    d.spentCents > 0
      ? ` ${formatDollars(d.spentCents)} spent`
      : d.spentCents < 0
        ? ` ${formatNet(d.spentCents)} credited`
        : "";
  const due = d.isFuture && d.bills.length > 0 ? ` ${formatDollars(d.futureBillCents)} due` : "";
  const bills = d.bills.length > 0 ? `, ${d.bills.map((b) => b.name).join(", ")}` : "";
  return `${Number(d.date.slice(8))}${spent}${due}, ${longDay(d.date)}${bills}`;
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

const datesOf = (period: Period): IsoDate[] =>
  period.kind === "day"
    ? [period.start]
    : Array.from({ length: WEEK }, (_, i) => addDays(period.end, -i));

let restoreFocus: IsoDate | null = null;

const MAX_BILL_ICONS = 2;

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
  const month = budgetMonth(period);
  const monthly = period.kind === "month";
  const monthDays = calendarView(core, month, today, viewOptions()).days.filter((d) => d.inMonth);
  const spill = (dates: IsoDate[]) =>
    dates
      .filter((date) => periodContains(period, date))
      .map((date) =>
        calendarView(core, monthOf(date), today, viewOptions()).days.find((d) => d.date === date),
      )
      .filter((d): d is CalendarDayView => d !== undefined);
  const firstDate = monthDays[0]?.date ?? `${month}-01`;
  const lastDate = monthDays.at(-1)?.date ?? `${month}-01`;
  const before = Array.from({ length: mondayRow(firstDate) }, (_, i) =>
    addDays(firstDate, i - mondayRow(firstDate)),
  );
  const after = Array.from({ length: WEEK - 1 - mondayRow(lastDate) }, (_, i) =>
    addDays(lastDate, i + 1),
  );
  const days = [...spill(before), ...monthDays, ...spill(after)];
  const { params } = useLocation();
  const dayParam = params.get("day");
  const selected = monthly ? (monthDays.find((d) => d.date === dayParam)?.date ?? null) : null;
  const setSelected = (date: IsoDate | null) => {
    const next = new URLSearchParams(params);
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
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind as string]));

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

  const monthRows = otherInRange(core, days[0]?.date ?? firstDate, days.at(-1)?.date ?? lastDate);
  const hasTransfers = (date: IsoDate): boolean =>
    splitOther(monthRows.get(date) ?? [], kinds).transfers.length > 0;

  const listed = monthly ? (selected ? [selected] : []) : datesOf(period);
  const from = listed.reduce((a, b) => (a < b ? a : b), listed[0] ?? firstDate);
  const to = listed.reduce((a, b) => (a > b ? a : b), listed[0] ?? firstDate);
  const billDays = new Map<IsoDate, CalendarBill[]>();
  for (const m of new Set(listed.map(monthOf)))
    for (const d of calendarView(core, m, today, viewOptions()).days) {
      const due = d.bills.filter((b) => !b.paid);
      if (d.inMonth && due.length > 0) billDays.set(d.date, due);
    }
  const data: DayData = {
    core,
    categories,
    kinds,
    counted: new Map(
      groupByDay(brandTransactions(spendingRowsIn(core, from, to))).map((g) => [g.date, g.items]),
    ),
    other: otherInRange(core, from, to),
    bills: billDays,
    daySpent: new Map(days.map((d) => [d.date, d.spentCents])),
  };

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
                aria-label={dayLabel(d)}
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
                .map((date) => <DayList key={date} date={date} data={data} onOpenTx={setOpenTx} />)}
        </div>
      </div>
      {openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null}
    </>
  );
};
