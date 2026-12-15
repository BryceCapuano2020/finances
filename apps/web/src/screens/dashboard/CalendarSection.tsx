import {
  addDays,
  type CalendarBill,
  type CalendarDay,
  type Category,
  calendarMonth,
  daySpentCents,
  type IsoDate,
  monthOf,
  netCents,
  type Period,
  periodContains,
  periodOf,
  spendingRowsIn,
} from "@finances/core";
import { ArrowLeftRight, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { useData } from "../../data.tsx";
import { usePeriod } from "../../hooks/usePeriod.ts";
import { longDay, mondayRow } from "../../lib/dates.ts";
import {
  formatCents,
  formatDollars,
  formatNet,
  formatSigned,
  rowsToShow,
  signed,
} from "../../lib/format.ts";
import { groupByDay, otherInRange, splitOther } from "../../lib/groupByDay.ts";
import { brandTransactions, coreSnapshot, type Transaction } from "../../lib/merchant.ts";
import { budgetMonth } from "../../lib/periodView.ts";
import { rowTone } from "../../lib/tone.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { TxDrawer } from "../cashflow/TxDrawer.tsx";
import { TxIcon, TxTitle } from "../transactions/TxTitle.tsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEK = 7;
const GRID_CELLS = WEEK * 6;
const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -WEEK,
  ArrowDown: WEEK,
};

const rowAmount = (
  t: Transaction,
  c: Category | undefined,
  cents = t.amountCents,
): { text: string; tone: string } =>
  c?.kind === "transfer"
    ? txAmount(t, c, true)
    : {
        text: formatSigned(cents),
        tone: t.amountCents > 0 ? "pos" : rowTone(c),
      };

const dayLabel = (d: CalendarDay): string => {
  const spent =
    d.spentCents > 0
      ? `, ${formatDollars(d.spentCents)} spent`
      : d.spentCents < 0
        ? `, ${formatDollars(-d.spentCents)} credited`
        : "";
  const bills = d.bills.length > 0 ? `, ${d.bills.map((b) => b.name).join(", ")}` : "";
  return `${longDay(d.date)}${spent}${bills}`;
};

const monthGrid = (days: CalendarDay[]): (CalendarDay | string)[] => {
  const cells: (CalendarDay | string)[] = Array.from(
    { length: mondayRow(days[0]?.date ?? "") },
    (_, i) => `lead-${i}`,
  );
  cells.push(...days);
  for (let i = 0; cells.length < GRID_CELLS; i += 1) cells.push(`tail-${i}`);
  return cells;
};

const datesOf = (period: Period, local: IsoDate): IsoDate[] => {
  if (period.kind === "day") return [period.start];
  if (period.kind === "month") return [local];
  return Array.from({ length: WEEK }, (_, i) => addDays(period.end, -i));
};

let restoreFocus: IsoDate | null = null;

export const CalendarSection = () => {
  const [period] = usePeriod();
  return <Calendar key={period.kind === "month" ? period.start : period.kind} period={period} />;
};

const Calendar = ({ period }: { period: Period }) => {
  const { snapshot, today } = useData();
  const [, setPeriod] = usePeriod();
  const core = coreSnapshot(snapshot);
  const month = budgetMonth(period);
  const monthDays = calendarMonth(core, month, today).filter((d) => d.inMonth);
  const spill = (dates: IsoDate[]) =>
    dates
      .filter((date) => periodContains(period, date))
      .map((date) => calendarMonth(core, monthOf(date), today).find((d) => d.date === date))
      .filter((d): d is CalendarDay => d !== undefined);
  const firstDate = monthDays[0]?.date ?? `${month}-01`;
  const lastDate = monthDays.at(-1)?.date ?? `${month}-01`;
  const before = Array.from({ length: mondayRow(firstDate) }, (_, i) =>
    addDays(firstDate, i - mondayRow(firstDate)),
  );
  const after = Array.from({ length: WEEK - 1 - mondayRow(lastDate) }, (_, i) =>
    addDays(lastDate, i + 1),
  );
  const days = [...spill(before), ...monthDays, ...spill(after)];
  const initial: IsoDate = days.find((d) => d.isToday)?.date ?? `${month}-01`;
  const [local, setLocal] = useState<IsoDate>(initial);
  const [cursor, setCursor] = useState<IsoDate | null>(null);
  const [openDay, setOpenDay] = useState<IsoDate | null>(null);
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
    period.kind === "month" ? date === local : periodContains(period, date);
  const first = period.kind === "month" ? local : period.start;
  const stop = cursor && days.some((d) => d.date === cursor) ? cursor : first;
  const tabStop = days.some((d) => d.date === stop) ? stop : days[0]?.date;

  const choose = (date: IsoDate) => {
    if (period.kind === "month") return setLocal(date);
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
    if (period.kind === "month") setLocal(next);
  };

  const monthRows = otherInRange(core, days[0]?.date ?? firstDate, days.at(-1)?.date ?? lastDate);
  const hasTransfers = (date: IsoDate): boolean =>
    splitOther(monthRows.get(date) ?? [], kinds).transfers.length > 0;

  const listed = datesOf(period, local);
  const from = listed.reduce((a, b) => (a < b ? a : b));
  const to = listed.reduce((a, b) => (a > b ? a : b));
  const counted = new Map(
    groupByDay(brandTransactions(spendingRowsIn(core, from, to))).map((g) => [g.date, g.items]),
  );
  const other = otherInRange(core, from, to);
  const billDays = new Map<IsoDate, CalendarBill[]>();
  for (const m of new Set(listed.map(monthOf)))
    for (const d of calendarMonth(core, m, today)) {
      const due = d.bills.filter((b) => !b.paid);
      if (d.inMonth && due.length > 0) billDays.set(d.date, due);
    }

  const txRow = (t: Transaction, cents?: number) => {
    const c = t.categoryId ? categories.get(t.categoryId) : undefined;
    const amount = rowAmount(t, c, cents);
    return (
      <li key={t.id}>
        <button
          type="button"
          className={`tx-link ${t.pending ? "pending" : ""}`}
          data-tx-open
          onClick={() => setOpenTx(t.id)}
        >
          <span className="mix-icon">
            <TxIcon
              tx={t}
              size={20}
              fallback={<CategoryIcon name={c?.name ?? ""} group={c?.group ?? ""} />}
            />
          </span>
          <TxTitle tx={t} className="grow" />
          {t.pending ? <span className="sr">Pending</span> : null}
          <span className={`num ${amount.tone}`}>{amount.text}</span>
        </button>
      </li>
    );
  };

  const block = (date: IsoDate) => {
    const rows = counted.get(date) ?? [];
    const shown = rowsToShow(rows.map((t) => -t.amountCents)).map((c) => -c);
    const split = splitOther(other.get(date) ?? [], kinds);
    const transfers = brandTransactions(split.transfers);
    const rest = brandTransactions(split.rest);
    const bills = billDays.get(date) ?? [];
    if (rows.length + rest.length + transfers.length + bills.length === 0) return null;
    const open = openDay === date;
    return (
      <section key={date} className="day-list" aria-label="Selected day">
        <div className="row-between">
          <h2>{longDay(date)}</h2>
          <span className="num total">
            {formatNet(
              rows.length > 0 ? -shown.reduce((sum, c) => sum + c, 0) : daySpentCents(core, date),
            )}
          </span>
        </div>
        {rows.length > 0 ? <ul>{rows.map((t, i) => txRow(t, shown[i]))}</ul> : null}
        {rest.length + bills.length + transfers.length > 0 ? (
          <h3 className="label">Not spending</h3>
        ) : null}
        <ul>
          {rest.map((t) => txRow(t))}
          {bills.map((b) => (
            <li key={`${b.name}-${b.amountCents}`}>
              <div className="tx-link">
                <span className="mix-icon">
                  <CategoryIcon
                    name={categories.get(b.categoryId)?.name ?? b.name}
                    group={categories.get(b.categoryId)?.group ?? ""}
                  />
                </span>
                <span className="grow">{b.name}</span>
                <span className="tag">Due</span>
                <span className="num">{formatCents(b.amountCents)}</span>
              </div>
            </li>
          ))}
          {transfers.length > 0 ? (
            <li className="group">
              <button
                type="button"
                className="more"
                aria-expanded={open}
                onClick={() => setOpenDay(open ? null : date)}
              >
                <span className="grow">Transfers</span>
                <span className="num muted">{transfers.length}</span>
                <span className="num muted">
                  {signed(netCents(split.transfers), formatDollars)}
                </span>
                {open ? (
                  <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
              {open ? <ul className="inside">{transfers.map((t) => txRow(t))}</ul> : null}
            </li>
          ) : null}
        </ul>
      </section>
    );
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
                className={`cal-day shade-${d.shade} ${d.isToday ? "today" : ""} ${d.isFuture ? "future" : ""}`}
                data-date={d.date}
                aria-pressed={selectedIn(d.date)}
                aria-label={dayLabel(d)}
                tabIndex={d.date === tabStop ? 0 : -1}
                onClick={() => choose(d.date)}
                onKeyDown={(e) => onKey(e, d.date)}
              >
                <span className="cal-top">
                  <span className="cal-num">{Number(d.date.slice(8))}</span>
                  {d.bills.map((b) => {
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
                </span>
                {d.spentCents > 0 ? (
                  <span className="num cal-amt">{formatDollars(d.spentCents)}</span>
                ) : null}
                {d.spentCents < 0 ? (
                  <span className="num cal-amt pos">{formatNet(d.spentCents)}</span>
                ) : null}
                {future ? (
                  <span className="num cal-amt muted">
                    {formatDollars(d.bills.reduce((sum, b) => sum + b.amountCents, 0))}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
      {listed.map(block)}
      {openTx ? <TxDrawer id={openTx} onClose={() => setOpenTx(null)} /> : null}
    </>
  );
};
