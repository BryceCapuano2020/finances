import {
  type CalendarDay,
  calendarMonth,
  dayTransactions,
  formatCents,
  formatDollars,
  type IsoDate,
  type IsoMonth,
  movedCents,
  otherByDay,
} from "@finances/core";
import { ArrowLeftRight, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { useData } from "../../data.tsx";
import { longDay } from "../../lib/dates.ts";
import { signed } from "../../lib/format.ts";
import { brandTransactions, coreSnapshot } from "../../lib/merchant.ts";
import { rowTone } from "../../lib/tone.ts";
import { TxIcon, TxTitle } from "../transactions/TxTitle.tsx";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK = 7;

const rowAmount = (cents: number): string =>
  cents > 0 ? signed(cents, formatCents) : formatCents(-cents);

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

export const CalendarSection = ({ month, day }: { month: IsoMonth; day?: IsoDate | undefined }) => {
  const { snapshot, today } = useData();
  const days = calendarMonth(coreSnapshot(snapshot), month, today);
  const picked = days.find((d) => d.date === day && d.inMonth)?.date;
  const initial: IsoDate = picked ?? days.find((d) => d.isToday)?.date ?? `${month}-01`;
  const other = otherByDay(coreSnapshot(snapshot), month);
  const [selected, setSelected] = useState<IsoDate>(initial);
  const [openDay, setOpenDay] = useState<IsoDate | null>(null);
  const groupOpen = openDay === selected;
  const grid = useRef<HTMLDivElement>(null);
  const pending = useRef<IsoDate | null>(null);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));

  useEffect(() => {
    setSelected(initial);
  }, [initial]);

  useEffect(() => {
    if (!pending.current) return;
    grid.current?.querySelector<HTMLElement>(`[data-date="${pending.current}"]`)?.focus();
    pending.current = null;
  });

  const move = (from: IsoDate, by: number) => {
    const index = days.findIndex((d) => d.date === from);
    const next = days[index + by];
    if (!next?.inMonth) return;
    pending.current = next.date;
    setSelected(next.date);
  };

  const onKey = (e: React.KeyboardEvent, date: IsoDate) => {
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -WEEK,
      ArrowDown: WEEK,
    };
    const by = step[e.key];
    if (by === undefined) return;
    e.preventDefault();
    move(date, by);
  };

  const rows = brandTransactions(dayTransactions(coreSnapshot(snapshot), selected));
  const movedCore = other.get(selected) ?? [];
  const moved = brandTransactions(movedCore);
  const txRow = (t: (typeof rows)[number]) => {
    const c = t.categoryId ? categories.get(t.categoryId) : undefined;
    return (
      <li key={t.id}>
        <TransactionLink id={t.id}>
          <span className="mix-icon">
            <TxIcon
              tx={t}
              size={20}
              fallback={<CategoryIcon name={c?.name ?? ""} group={c?.group ?? ""} />}
            />
          </span>
          <TxTitle tx={t} className="grow" />
          {t.pending ? <span className="tag">Pending</span> : null}
          <span className={`num ${t.amountCents > 0 ? "pos" : rowTone(c)}`}>
            {rowAmount(t.amountCents)}
          </span>
        </TransactionLink>
      </li>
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
          {days.map((d) => {
            const future = d.isFuture && d.bills.length > 0;
            return (
              <button
                key={d.date}
                type="button"
                className={`cal-day shade-${d.shade} ${d.isToday ? "today" : ""} ${d.inMonth ? "" : "out"}`}
                data-date={d.date}
                aria-pressed={d.date === selected}
                aria-label={dayLabel(d)}
                tabIndex={d.date === selected ? 0 : -1}
                disabled={!d.inMonth}
                onClick={() => setSelected(d.date)}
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
                  {other.has(d.date) && d.inMonth ? (
                    <span className="cal-other">
                      <ArrowLeftRight size={14} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  ) : null}
                </span>
                {d.inMonth && d.spentCents > 0 ? (
                  <span className="num cal-amt">{formatDollars(d.spentCents)}</span>
                ) : null}
                {d.inMonth && d.spentCents < 0 ? (
                  <span className="num cal-amt pos">{signed(-d.spentCents, formatDollars)}</span>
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
      {rows.length + moved.length > 0 ? (
        <section className="day-list" aria-label="Selected day">
          <div className="row-between">
            <h2>{longDay(selected)}</h2>
            <span className="num total">
              {formatDollars(rows.reduce((sum, t) => sum - t.amountCents, 0))}
            </span>
          </div>
          <ul>
            {rows.map(txRow)}
            {moved.length > 0 ? (
              <li className="group">
                <button
                  type="button"
                  className="more"
                  aria-expanded={groupOpen}
                  onClick={() => setOpenDay(groupOpen ? null : selected)}
                >
                  Transfers
                  <span className="num">{moved.length}</span>
                  <span className="num">{formatDollars(movedCents(movedCore))}</span>
                  {groupOpen ? (
                    <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
                {groupOpen ? <ul>{moved.map(txRow)}</ul> : null}
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
    </>
  );
};
