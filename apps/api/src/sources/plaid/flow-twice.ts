import { addDays, type IsoDate } from "@finances/core";

export interface DatedFlow {
  plaidId: string;
  accountId: string;
  date: IsoDate;
  amountCents: number;
  /** "cash" is the money arriving or leaving, "trade" the buy or sale booked for it. */
  side: "cash" | "trade" | "other";
}

const total = (flows: DatedFlow[]) => flows.reduce((sum, f) => sum + f.amountCents, 0);

const MAX_SUMS = 4096;

const days = (flows: DatedFlow[]) => {
  const found = new Map<IsoDate, DatedFlow[]>();
  for (const f of flows) found.set(f.date, [...(found.get(f.date) ?? []), f]);
  return [...found.values()];
};

// Rows of one day that add up to the amount: all of them, or else some of them.
const adding = (rows: DatedFlow[], cents: number): DatedFlow[] | undefined => {
  if (total(rows) === cents) return rows;
  const sums = new Map<number, DatedFlow[]>([[0, []]]);
  for (const row of rows.filter((r) => Math.sign(r.amountCents) === Math.sign(cents)))
    for (const [sum, taken] of [...sums]) {
      const next = sum + row.amountCents;
      if (Math.abs(next) <= Math.abs(cents) && !sums.has(next) && sums.size < MAX_SUMS)
        sums.set(next, [...taken, row]);
    }
  return sums.get(cents);
};

const addingWithinADay = (rows: DatedFlow[], cents: number) => {
  for (const day of days(rows)) {
    const found = adding(day, cents);
    if (found) return found;
  }
};

// Some banks list one payment as a cash row and again as a buy or a sale. The cash row counts.
// A buy follows its cash by a day at most. A sale may also come the day before the cash leaves.
const follows = (cash: DatedFlow, trade: DatedFlow) =>
  trade.accountId === cash.accountId &&
  (trade.date === cash.date ||
    trade.date === addDays(cash.date, 1) ||
    (cash.amountCents < 0 && trade.date === addDays(cash.date, -1)));

/** The ids of the trades that repeat a cash row, each cash row answering for money once. */
export const listedTwice = (flows: DatedFlow[]): Set<string> => {
  const byDay = (side: DatedFlow["side"]) =>
    flows.filter((f) => f.side === side).sort((a, b) => a.date.localeCompare(b.date));
  const cash = byDay("cash");
  const trades = byDay("trade");
  const twice = new Set<string>();
  const used = new Set<DatedFlow>();
  const open = (c: DatedFlow) => trades.filter((t) => !twice.has(t.plaidId) && follows(c, t));
  const cancel = (paid: DatedFlow[], found: DatedFlow[]) => {
    for (const c of paid) used.add(c);
    for (const t of found) twice.add(t.plaidId);
  };

  // The earliest first, so a run of equal payments pairs off to its end.
  for (const c of cash) {
    const same = open(c).find((t) => t.amountCents === c.amountCents);
    if (same) cancel([c], [same]);
  }
  // One payment that bought several funds.
  for (const c of cash.filter((c) => !used.has(c))) {
    const found = addingWithinADay(open(c), c.amountCents);
    if (found) cancel([c], found);
  }
  // Several payments of a day that one buy or sale took.
  for (const trade of trades.filter((t) => !twice.has(t.plaidId))) {
    const paid = cash.filter((c) => !used.has(c) && follows(c, trade));
    const found = addingWithinADay(paid, trade.amountCents);
    if (found) cancel(found, [trade]);
  }
  return twice;
};
