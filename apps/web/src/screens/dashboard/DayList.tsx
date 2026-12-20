import {
  type CalendarBill,
  type Category,
  daySpentCents,
  type IsoDate,
  monthOf,
  netCents,
  type Snapshot,
} from "@finances/core";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { longDay } from "../../lib/dates.ts";
import { formatCents, formatDollars, formatNet, rowShown, signed } from "../../lib/format.ts";
import { splitOther } from "../../lib/groupByDay.ts";
import { brandTransactions, type Transaction } from "../../lib/merchant.ts";
import { DayRow } from "./DayRow.tsx";

export interface DayData {
  core: Snapshot;
  categories: Map<string, Category>;
  kinds: Map<string, string>;
  counted: Map<IsoDate, Transaction[]>;
  other: Map<IsoDate, Snapshot["transactions"]>;
  bills: Map<IsoDate, CalendarBill[]>;
  daySpent: Map<IsoDate, number>;
}

/** What a day holds, or null when it holds nothing worth a panel. */
export const dayHolds = (data: DayData, date: IsoDate): boolean => {
  const split = splitOther(data.other.get(date) ?? [], data.kinds);
  return (
    (data.counted.get(date)?.length ?? 0) +
      split.rest.length +
      split.transfers.length +
      (data.bills.get(date)?.length ?? 0) >
    0
  );
};

export const DayList = ({
  date,
  data,
  onOpenTx,
  back,
}: {
  date: IsoDate;
  data: DayData;
  onOpenTx: (id: string) => void;
  back?: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const rows = data.counted.get(date) ?? [];
  const split = splitOther(data.other.get(date) ?? [], data.kinds);
  const transfers = brandTransactions(split.transfers);
  const rest = brandTransactions(split.rest);
  const bills = data.bills.get(date) ?? [];
  const empty = !dayHolds(data, date);
  const category = (id: string | null) => (id ? data.categories.get(id) : undefined);
  const row = (t: Transaction, cents?: number) => (
    <DayRow key={t.id} tx={t} category={category(t.categoryId)} cents={cents} onOpen={onOpenTx} />
  );
  return (
    <section className="day-list" aria-label="Selected day">
      <div className="row-between">
        <h2>{longDay(date)}</h2>
        {back ? (
          <button type="button" className="btn ghost" onClick={back}>
            Recent
          </button>
        ) : null}
        {empty ? null : (
          <span className="num total">
            {formatNet(data.daySpent.get(date) ?? rowShown(daySpentCents(data.core, date)))}
          </span>
        )}
      </div>
      {empty ? <p className="muted small">No transactions</p> : null}
      {rows.length > 0 ? <ul>{rows.map((t) => row(t, rowShown(t.amountCents)))}</ul> : null}
      {rest.length + bills.length + transfers.length > 0 ? (
        <h3 className="label">Not spending</h3>
      ) : null}
      <ul>
        {rest.map((t) => row(t))}
        {bills.map((b) => (
          <li key={`${b.name}-${b.amountCents}`}>
            <BillLink id={b.categoryId} month={monthOf(date)}>
              <span className="mix-icon">
                <CategoryIcon
                  name={category(b.categoryId)?.name ?? b.name}
                  group={category(b.categoryId)?.group ?? ""}
                />
              </span>
              <span className="grow">{b.name}</span>
              <span className="tag">Due</span>
              <span className="num">{formatCents(b.amountCents)}</span>
            </BillLink>
          </li>
        ))}
        {transfers.length > 0 ? (
          <li className="group">
            <button
              type="button"
              className="more"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <span className="grow">Transfers</span>
              <span className="num muted">{transfers.length}</span>
              <span className="num muted">{signed(netCents(split.transfers), formatDollars)}</span>
              {open ? (
                <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            {open ? <ul className="inside">{transfers.map((t) => row(t))}</ul> : null}
          </li>
        ) : null}
      </ul>
    </section>
  );
};
