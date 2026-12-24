import { addDays, daysBetween } from "../dates.ts";
import type { Cents, DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { smoothDips } from "../networth/smooth.ts";
import { carriedTotal } from "./carry.ts";

// How long after an account's first balance its bank may still date the deposit inside it.
const LATE_DEPOSIT_DAYS = 7;
// The part of a deposit a balance must rise by to show it as new money.
const DEPOSIT_SHOWS = 0.8;
// How far apart money may leave one own account and show in another.
const MOVE_DAYS = 7;
// How near a fall and an arrival must be to be the same money.
const SAME_MONEY = 0.05;
// A move takes at least this part of the account. A larger fall that matches nothing is unreadable.
const LARGE_FALL = 0.2;
// A smaller step down is the market.
const ORDINARY_FALL = 0.02;
// An arrival within this many times a smaller fall, either way, could be that money.
const COMPARABLE = 2;

export interface ReturnFlow extends InvestmentFlow {
  /** Set on money leaving an account: the part of the whole that left. */
  share?: number;
}

interface Arrival {
  accountId: string;
  date: IsoDate;
  amountCents: Cents;
  after: IsoDate;
}

// Consecutive steps down in one account, no longer than a move takes.
type Fall = DatedBalance[];

const arrivalsOf = (rows: DatedBalance[]): Arrival[] => {
  let lastFunded: IsoDate = "";
  return rows.flatMap((row, i) => {
    if (row.balanceCents <= 0) return [];
    const after = lastFunded;
    lastFunded = row.date;
    if ((rows[i - 1]?.balanceCents ?? 0) > 0) return [];
    return [{ accountId: row.accountId, date: row.date, amountCents: row.balanceCents, after }];
  });
};

const fallsOf = (rows: DatedBalance[]): Fall[] => {
  const falls: Fall[] = [];
  let open: Fall | null = null;
  rows.slice(1).forEach((row, i) => {
    const before = rows[i] as DatedBalance;
    const drop = before.balanceCents - row.balanceCents;
    if (before.balanceCents <= 0 || drop < ORDINARY_FALL * before.balanceCents) open = null;
    else if (open && daysBetween((open[0] as DatedBalance).date, row.date) <= MOVE_DAYS)
      open.push(row);
    else {
      open = [before, row];
      falls.push(open);
    }
  });
  return falls;
};

const showsIn = (rows: DatedBalance[], flow: InvestmentFlow): boolean => {
  const before = rows.filter((b) => b.date < flow.date).at(-1);
  const later = rows.filter((b) => b.date >= flow.date);
  const [next] = later;
  if (!before || !next) return false;
  const until = addDays(next.date, LATE_DEPOSIT_DAYS);
  return later.some(
    (b) =>
      b.date <= until && b.balanceCents - before.balanceCents >= DEPOSIT_SHOWS * flow.amountCents,
  );
};

const insideFirstBalance = (
  flow: InvestmentFlow,
  arrival: Arrival,
  rows: DatedBalance[],
): boolean =>
  flow.accountId === arrival.accountId &&
  flow.date > arrival.after &&
  (flow.date <= arrival.date ||
    (flow.amountCents > 0 &&
      flow.date <= addDays(arrival.date, LATE_DEPOSIT_DAYS) &&
      !showsIn(rows, flow)));

const sameMoney = (cents: Cents, amount: Cents) => Math.abs(cents - amount) <= SAME_MONEY * amount;

// Takes the arrivals that are this money, one of them or all near it together.
const claim = (near: Arrival[], cents: Cents, used: Set<Arrival>): boolean => {
  const free = near.filter((a) => !used.has(a));
  const one = free.find((a) => sameMoney(cents, a.amountCents));
  const all = sameMoney(
    cents,
    free.reduce((sum, a) => sum + a.amountCents, 0),
  );
  const found = one ? [one] : all ? free : [];
  for (const a of found) used.add(a);
  return found.length > 0;
};

// What moved in or out of the accounts for a return, so that neither reads as a gain or a loss.
// Null when a fall can be read as either a move or a loss.
export const returnFlows = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): ReturnFlow[] | null => {
  const known = balances.filter((b) => b.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const accounts = [...new Set(known.map((b) => b.accountId))].map((id) => {
    const rows = smoothDips(known.filter((b) => b.accountId === id));
    return { id, rows, falls: fallsOf(rows) };
  });
  const arrivals = accounts.flatMap((a) => arrivalsOf(a.rows)).filter((a) => a.date > from);
  const used = new Set<Arrival>();
  const gone: { accountId: string; date: IsoDate; cents: Cents }[] = [];
  const held = new Set(
    flows.filter((f) =>
      arrivals.some((a) =>
        insideFirstBalance(f, a, accounts.find((x) => x.id === a.accountId)?.rows ?? []),
      ),
    ),
  );
  for (const { id, rows, falls } of accounts) {
    for (const fall of falls) {
      const [start, ...steps] = fall as [DatedBalance, ...DatedBalance[]];
      const end = steps.at(-1) as DatedBalance;
      if (end.date <= from) continue;
      const mine = flows.filter((f) => f.accountId === id && f.date > start.date);
      const emptied = end.balanceCents === 0;
      if (!emptied) {
        const reported = mine.filter((f) => f.date <= end.date);
        const missing = reported.reduce(
          (sum, f) => sum + f.amountCents,
          start.balanceCents - end.balanceCents,
        );
        if (missing < ORDINARY_FALL * start.balanceCents) continue;
        const near = arrivals.filter(
          (a) =>
            a.accountId !== id &&
            a.date >= addDays((steps[0] as DatedBalance).date, -MOVE_DAYS) &&
            a.date <= addDays(end.date, MOVE_DAYS),
        );
        if (missing < LARGE_FALL * start.balanceCents) {
          const could = (a: Arrival) =>
            a.amountCents <= COMPARABLE * missing && missing <= COMPARABLE * a.amountCents;
          if (near.some(could)) return null;
          continue;
        }
        if (!claim(near, missing, used)) return null;
      }
      const refilled = rows.find((b) => b.date > end.date && b.balanceCents > 0)?.date;
      const until = emptied ? (refilled ?? "9999-12-31") : end.date;
      for (const f of mine) if (f.date <= until) held.add(f);
      steps.forEach((step, i) => {
        const cents = (fall[i] as DatedBalance).balanceCents - step.balanceCents;
        if (step.date > from) gone.push({ accountId: id, date: step.date, cents });
      });
    }
  }
  const left = new Map<IsoDate, Cents>();
  const departures = gone.map(({ accountId, date, cents }): ReturnFlow => {
    const before = carriedTotal(known, addDays(date, -1)) - (left.get(date) ?? 0);
    left.set(date, (left.get(date) ?? 0) + cents);
    return { accountId, date, amountCents: -cents, share: Math.min(1, cents / before) };
  });
  const arriving = arrivals.map(
    ({ accountId, date, amountCents }): ReturnFlow => ({ accountId, date, amountCents }),
  );
  return [...flows.filter((f) => !held.has(f)), ...departures, ...arriving].sort(
    (a, b) => a.date.localeCompare(b.date) || a.amountCents - b.amountCents,
  );
};
