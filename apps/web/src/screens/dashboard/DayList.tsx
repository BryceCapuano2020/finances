import { type IsoDate, monthOf } from "@finances/core";
import { type DayData, dayParts } from "@finances/views/overview/day";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { longDay } from "../../lib/dates.ts";
import { formatCents, rowShown, shownFormat } from "../../lib/format.ts";
import { brandTransactions, type Transaction } from "../../lib/merchant.ts";
import { DayRow } from "./DayRow.tsx";

export const DayList = ({
  date,
  data,
  onOpenTx,
  today,
  back,
}: {
  today: IsoDate;
  date: IsoDate;
  data: DayData;
  onOpenTx: (id: string) => void;
  back?: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const day = dayParts(shownFormat(), data, date);
  const { empty, bills } = day;
  const rows = brandTransactions(day.rows);
  const transfers = brandTransactions(day.transfers);
  const rest = brandTransactions(day.rest);
  const category = (id: string | null) => (id ? data.categories.get(id) : undefined);
  const row = (t: Transaction, cents?: number) => (
    <DayRow key={t.id} tx={t} category={category(t.categoryId)} cents={cents} onOpen={onOpenTx} />
  );
  return (
    <section className="day-list" aria-label="Selected day">
      <div className="row-between">
        <h2>{longDay(date, today)}</h2>
        {back ? (
          <button type="button" className="btn ghost" onClick={back}>
            Recent
          </button>
        ) : null}
        {empty ? null : <span className="num total">{day.total}</span>}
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
            <BillLink id={b.billId} month={monthOf(date)}>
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
              <span className="num muted">{day.transfersTotal}</span>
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
