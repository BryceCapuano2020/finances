import {
  type CalendarBill,
  type Category,
  daySpentCents,
  type IsoDate,
  netCents,
  type Snapshot,
  splitTransfers,
  type Transaction,
} from "@finances/core";
import { type MoneyFormat, signedBy } from "../format.ts";
import { rowTone } from "../tone.ts";
import { txAmount } from "../tx-amount.ts";

export interface DayData {
  core: Snapshot;
  categories: Map<string, Category>;
  kinds: Map<string, string>;
  counted: Map<IsoDate, Transaction[]>;
  other: Map<IsoDate, Transaction[]>;
  bills: Map<IsoDate, CalendarBill[]>;
  daySpent: Map<IsoDate, number>;
}

export const dayRowAmount = (
  money: MoneyFormat,
  tx: Pick<Transaction, "amountCents">,
  category: Category | undefined,
  cents = tx.amountCents,
): { text: string; tone: string } =>
  category?.kind === "transfer"
    ? txAmount(money, tx, category, true)
    : { text: money.formatSigned(cents), tone: tx.amountCents > 0 ? "pos" : rowTone(category) };

export const dayHolds = (data: DayData, date: IsoDate): boolean => {
  const split = splitTransfers(data.other.get(date) ?? [], data.kinds);
  return (
    (data.counted.get(date)?.length ?? 0) +
      split.rest.length +
      split.transfers.length +
      (data.bills.get(date)?.length ?? 0) >
    0
  );
};

export const dayParts = (money: MoneyFormat, data: DayData, date: IsoDate) => {
  const split = splitTransfers(data.other.get(date) ?? [], data.kinds);
  const empty = !dayHolds(data, date);
  return {
    rows: data.counted.get(date) ?? [],
    rest: split.rest,
    transfers: split.transfers,
    bills: data.bills.get(date) ?? [],
    empty,
    total: empty
      ? null
      : money.formatNet(data.daySpent.get(date) ?? money.rowShown(daySpentCents(data.core, date))),
    transfersTotal: signedBy(netCents(split.transfers), money.formatDollars),
  };
};
