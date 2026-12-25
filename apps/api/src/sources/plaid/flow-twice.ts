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

const groups = (flows: DatedFlow[], key: (f: DatedFlow) => string) => {
  const found = new Map<string, DatedFlow[]>();
  for (const f of flows) {
    const group = found.get(key(f));
    if (group) group.push(f);
    else found.set(key(f), [f]);
  }
  return [...found.values()];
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
  const cash = flows.filter((f) => f.side === "cash").sort((a, b) => a.date.localeCompare(b.date));
  const trades = flows
    .filter((f) => f.side === "trade")
    .sort((a, b) => a.date.localeCompare(b.date));
  const twice = new Set<string>();
  const used = new Set<DatedFlow>();
  const open = (c: DatedFlow) => trades.filter((t) => !twice.has(t.plaidId) && follows(c, t));
  const cancel = (paid: DatedFlow[], found: DatedFlow[]) => {
    for (const c of paid) used.add(c);
    for (const t of found) twice.add(t.plaidId);
  };
  const days = (rows: DatedFlow[]) => groups(rows, (f) => f.date);

  for (const c of cash) {
    const same = open(c)
      .filter((t) => t.amountCents === c.amountCents)
      .sort((a, b) => Number(b.date === c.date) - Number(a.date === c.date))[0];
    if (same) cancel([c], [same]);
  }
  // One payment that bought several funds.
  for (const c of cash.filter((c) => !used.has(c))) {
    const day = days(open(c)).find((rows) => total(rows) === c.amountCents);
    if (day) cancel([c], day);
  }
  // Several payments of a day that one trade, or several, took.
  for (const paid of days(cash.filter((c) => !used.has(c)))) {
    for (const same of groups(paid, (c) => c.accountId)) {
      const [first] = same as [DatedFlow, ...DatedFlow[]];
      const day = days(open(first)).find((rows) => total(rows) === total(same));
      if (day) cancel(same, day);
    }
  }
  return twice;
};
