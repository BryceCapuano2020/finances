import { addDays, daysBetween } from "../dates.ts";
import type { Cents, DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { upperBound } from "../networth/bisect.ts";
import { smoothDips } from "../networth/smooth.ts";
import { carriedTotals } from "./carry.ts";

// How long after an account's first balance its bank may still date the deposit inside it.
const LATE_DEPOSIT_DAYS = 7;
// The part of a deposit a balance must rise by to show it as new money.
const DEPOSIT_SHOWS = 0.8;
// How far apart money may leave one own account and show in another.
const MOVE_DAYS = 7;
// A deposit under this part of the first balance cannot be told from a market day.
const LATE_SHARE = 0.05;
// How near a fall and an arrival must be to be the same money.
const SAME_MONEY = 0.05;
// A move takes at least this part of the account. A larger fall that matches nothing is unreadable.
const LARGE_FALL = 0.2;
// A smaller step down is the market.
const ORDINARY_FALL = 0.02;
// A smaller step is never taken for the other end of a move one bank reports.
const SILENT_STEP = 0.05;
// An arrival within this many times a smaller fall, either way, could be that money.
const COMPARABLE = 2;

export interface ReturnFlow extends InvestmentFlow {
  /** Set on money leaving an account: the part of the whole that left. */
  share?: number;
  /** Money that moved without its bank saying so, which leaves that account's own figures unknown. */
  unreported?: boolean;
}

interface Arrival {
  accountId: string;
  date: IsoDate;
  amountCents: Cents;
  after: IsoDate;
}

// Consecutive steps down in one account, no longer than a move takes.
type Fall = DatedBalance[];

const datedUpTo = <T extends { date: IsoDate }>(sorted: T[], day: IsoDate): number =>
  upperBound(sorted, day, (item) => item.date);

const datedFrom = <T extends { date: IsoDate }>(sorted: T[], day: IsoDate): number =>
  datedUpTo(sorted, addDays(day, -1));

const datedWithin = <T extends { date: IsoDate }>(sorted: T[], first: IsoDate, last: IsoDate) =>
  sorted.slice(datedFrom(sorted, first), datedUpTo(sorted, last));

// Each account's items in date order.
const byAccount = <T extends { accountId: string; date: IsoDate }>(items: T[]) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.accountId);
    if (group) group.push(item);
    else groups.set(item.accountId, [item]);
  }
  for (const group of groups.values()) group.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
};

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

// Whether a balance step is large enough to hold this deposit.
const holds = (step: { change: Cents }, cents: Cents): boolean =>
  cents > 0 && step.change >= DEPOSIT_SHOWS * cents;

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
    (flow.amountCents >= LATE_SHARE * arrival.amountCents &&
      flow.date <= addDays(arrival.date, LATE_DEPOSIT_DAYS) &&
      !showsIn(rows, flow)));

// Money another account says it sent, which a deposit of this size could hold.
const sentFor = (deposit: InvestmentFlow, flows: InvestmentFlow[]) =>
  flows.filter(
    (f) =>
      f.accountId !== deposit.accountId &&
      // It can take as long to arrive as a move does, and then be dated late.
      Math.abs(daysBetween(f.date, deposit.date)) <= MOVE_DAYS + LATE_DEPOSIT_DAYS &&
      f.amountCents < 0 &&
      -f.amountCents <= (1 + SAME_MONEY) * deposit.amountCents,
  );

/**
 * Flows without a first deposit dated late, which is already inside the account's first balance.
 */
export const newMoney = (balances: DatedBalance[], flows: InvestmentFlow[]): InvestmentFlow[] => {
  const firsts = new Map(
    [...new Set(flows.map((f) => f.accountId))].map((id) => {
      const rows = smoothDips(
        balances.filter((b) => b.accountId === id).sort((a, b) => a.date.localeCompare(b.date)),
      );
      return [id, { rows, first: arrivalsOf(rows)[0] }];
    }),
  );
  return flows.filter((f) => {
    const { rows, first } = firsts.get(f.accountId) as { rows: DatedBalance[]; first?: Arrival };
    return !first || f.date <= first.date || !insideFirstBalance(f, first, rows);
  });
};

const sameMoney = (cents: Cents, amount: Cents) => Math.abs(cents - amount) <= SAME_MONEY * amount;

// Takes what is this money, one of them or all near it together.
const claim = <T extends { amountCents: Cents }>(
  near: T[],
  cents: Cents,
  used: Set<T>,
): boolean => {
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
  reported: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): ReturnFlow[] | null => {
  const { moved, redated, unclear } = oneSidedMoves(balances, reported, from, to);
  if (unclear) return null;
  const dated = reported.map((f) => ({ ...f, date: redated.get(f) ?? f.date }));
  const flows: ReturnFlow[] = [...dated, ...moved];
  const sorted = [...balances].sort((a, b) => a.date.localeCompare(b.date));
  const known = sorted.filter((b) => b.date <= to);
  const accounts = [...new Set(known.map((b) => b.accountId))].map((id) => {
    const rows = smoothDips(sorted.filter((b) => b.accountId === id)).filter((b) => b.date <= to);
    return { id, rows, falls: fallsOf(rows) };
  });
  const everyArrival = accounts.flatMap((a) => arrivalsOf(a.rows));
  const arrivals = everyArrival.filter((a) => a.date > from);
  const used = new Set<Arrival>();
  const flowsOf = byAccount(flows);
  const gone: { accountId: string; date: IsoDate; cents: Cents; unreported: boolean }[] = [];
  const held = new Set(
    flows.filter((f) =>
      everyArrival.some((a) =>
        insideFirstBalance(f, a, accounts.find((x) => x.id === a.accountId)?.rows ?? []),
      ),
    ),
  );
  for (const { id, rows, falls } of accounts) {
    for (const fall of falls) {
      const [start, ...steps] = fall as [DatedBalance, ...DatedBalance[]];
      const end = steps.at(-1) as DatedBalance;
      if (end.date <= from) continue;
      const own = flowsOf.get(id) ?? [];
      const after = addDays(start.date, 1);
      const byEnd = datedWithin(own, after, end.date);
      const emptied = end.balanceCents === 0;
      // A deposit dated late is already in the balance the fall starts from.
      const missing = byEnd
        .filter((f) => !shownBy(rows, f, start.date))
        .reduce((sum, f) => sum + f.amountCents, start.balanceCents - end.balanceCents);
      const unreported = missing >= ORDINARY_FALL * start.balanceCents;
      if (!emptied) {
        if (!unreported) continue;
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
      let until = end.date;
      if (emptied) {
        let i = datedUpTo(rows, end.date);
        while (rows[i] && !((rows[i] as DatedBalance).balanceCents > 0)) i += 1;
        until = rows[i]?.date ?? "9999-12-31";
      }
      for (const f of datedWithin(own, after, until)) held.add(f);
      // An emptied account's reported withdrawals say better than its last balance what left it.
      const sent = byEnd.reduce((sum, f) => sum - f.amountCents, 0);
      const scale = emptied && sameMoney(sent, start.balanceCents) ? sent / start.balanceCents : 1;
      steps.forEach((step, i) => {
        const drop = (fall[i] as DatedBalance).balanceCents - step.balanceCents;
        const cents = Math.round(drop * scale);
        if (step.date > from) gone.push({ accountId: id, date: step.date, cents, unreported });
      });
    }
  }
  const totalOn = carriedTotals(known);
  const left = new Map<IsoDate, Cents>();
  const departures = gone.map(({ accountId, date, cents, unreported }): ReturnFlow => {
    const before = totalOn(addDays(date, -1)) - (left.get(date) ?? 0);
    left.set(date, (left.get(date) ?? 0) + cents);
    const share = Math.min(1, cents / before);
    return { accountId, date, amountCents: -cents, share, unreported };
  });
  const arriving = arrivals.map(({ accountId, date, amountCents, after }): ReturnFlow => {
    const paidIn = flows
      .filter((f) => f.accountId === accountId && f.date > after && f.amountCents > 0)
      .filter((f) => f.date <= addDays(date, LATE_DEPOSIT_DAYS))
      .reduce((sum, f) => sum + f.amountCents, 0);
    const refill = after !== "" && !sameMoney(paidIn, amountCents);
    return { accountId, date, amountCents, unreported: refill };
  });
  return [...flows.filter((f) => !held.has(f)), ...departures, ...arriving].sort(
    (a, b) => a.date.localeCompare(b.date) || a.amountCents - b.amountCents,
  );
};

interface Step {
  accountId: string;
  since: IsoDate;
  date: IsoDate;
  change: Cents;
  before: Cents;
  amountCents: Cents;
}

const stepsOf = (balances: DatedBalance[], from: IsoDate, to: IsoDate) => {
  const sorted = [...balances].sort((a, b) => a.date.localeCompare(b.date));
  const rows = new Map(
    [...new Set(sorted.map((b) => b.accountId))].map((id) => [
      id,
      smoothDips(sorted.filter((b) => b.accountId === id)),
    ]),
  );
  const steps = [...rows].flatMap(([accountId, own]) =>
    own.flatMap((row, i): Step[] => {
      if (row.date <= from || row.date > to) return [];
      const { date: since = "", balanceCents: before = 0 } = own[i - 1] ?? {};
      const change = row.balanceCents - before;
      const amountCents = Math.abs(change);
      return [{ accountId, since, date: row.date, change, before, amountCents }];
    }),
  );
  return { rows, steps };
};

// Whether a deposit dated after `day` was already in the balance by then.
const shownBy = (rows: DatedBalance[], flow: InvestmentFlow, day: IsoDate): boolean => {
  if (flow.amountCents <= 0) return false;
  const end = datedUpTo(rows, day);
  for (let i = datedFrom(rows, addDays(flow.date, -LATE_DEPOSIT_DAYS)); i < end; i += 1) {
    const rise = (rows[i] as DatedBalance).balanceCents - (rows[i - 1]?.balanceCents ?? 0);
    if (2 * rise >= flow.amountCents) return true;
  }
  return false;
};

// Whether the reporting account moved by a like share over the same days, which makes it the market.
const marketMoved = (own: DatedBalance[], flows: InvestmentFlow[], step: Step): boolean => {
  const at = (day: IsoDate) => own[datedUpTo(own, day) - 1]?.balanceCents ?? 0;
  const before = at(step.since);
  if (before <= 0) return false;
  // A deposit the balance showed on an earlier day is not part of these days.
  const paid = datedWithin(flows, addDays(step.since, 1), step.date)
    .filter((f) => !shownBy(own, f, step.since))
    .reduce((sum, f) => sum + f.amountCents, 0);
  const ratio = (at(step.date) - before - paid) / before / (step.change / step.before);
  return ratio >= 1 / COMPARABLE && ratio <= COMPARABLE;
};

// Deposits of an account that opens after `from` which are already in its first balance.
const openingDeposits = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
): InvestmentFlow[] => {
  const kept = new Set(newMoney(balances, flows));
  const { rows } = stepsOf(balances, from, from);
  return flows.filter((f) => {
    const first = rows.get(f.accountId)?.find((b) => b.balanceCents > 0)?.date;
    return f.amountCents > 0 && !!first && first > from && (f.date <= first || !kept.has(f));
  });
};

/** Opening deposits another account reports sending, which a total counts so the two cancel. */
export const movedIn = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
): InvestmentFlow[] =>
  openingDeposits(balances, flows, from).filter((deposit) =>
    sentFor(deposit, flows).some((o) => sameMoney(-o.amountCents, deposit.amountCents)),
  );

/**
 * Moves only one bank reports. `moved` is the other end of each one whose size and days match.
 * `unclear` says a large change could be that end but does not match. `concerned` are the accounts
 * whose paid-in money cannot be told.
 */
export const oneSidedMoves = (
  balances: DatedBalance[],
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
) => {
  const { rows, steps } = stepsOf(balances, from, to);
  const flowsOf = byAccount(flows);
  const stepsBy = byAccount(steps);
  const around = <T extends { date: IsoDate }>(sorted: T[], day: IsoDate, days: number) =>
    datedWithin(sorted, addDays(day, -days), addDays(day, days));
  const coveredBy = ({ accountId, date, change }: Step) =>
    around(flowsOf.get(accountId) ?? [], date, MOVE_DAYS)
      .filter((f) => Math.sign(f.amountCents) === Math.sign(change))
      .reduce((sum, f) => sum + Math.abs(f.amountCents), 0) >=
    DEPOSIT_SHOWS * Math.abs(change);
  const answers = new Map<Step, boolean>();
  const told = (step: Step): boolean => {
    const answer = answers.get(step) ?? coveredBy(step);
    answers.set(step, answer);
    return answer;
  };
  const concerned = new Set<string>();
  const moved: ReturnFlow[] = [];
  const redated = new Map<InvestmentFlow, IsoDate>();
  const used = new Set<Step>();
  let unclear = false;
  // An opening deposit holding more than another account sent leaves what was new unsaid.
  for (const deposit of openingDeposits(balances, flows, from).filter((f) => f.date <= to)) {
    const sent = sentFor(deposit, flows);
    if (sent.some((o) => sameMoney(-o.amountCents, deposit.amountCents))) continue;
    for (const o of sent) concerned.add(deposit.accountId).add(o.accountId);
  }
  // An account emptied without a report says as much as one: the money may show in another.
  const emptied = steps
    .filter((s) => s.before > 0 && s.before + s.change === 0 && !told(s))
    .map((s) => ({ accountId: s.accountId, date: s.date, amountCents: s.change, silent: true }));
  const reported = flows.filter((f) => f.date > from && f.date <= to);
  const sources = reported.map((f) => ({ ...f, silent: false, told: f }));
  for (const flow of [...sources, ...emptied.map((f) => ({ ...f, told: null }))]) {
    const size = Math.abs(flow.amountCents);
    // A deposit can also be dated late, after the move itself.
    const days = flow.amountCents > 0 ? MOVE_DAYS + LATE_DEPOSIT_DAYS : MOVE_DAYS;
    const closeBy = (id: string) => around(stepsBy.get(id) ?? [], flow.date, days);
    const others = [...rows.keys()]
      .filter((id) => id !== flow.accountId)
      .flatMap(closeBy)
      .filter((s) => Math.sign(s.change) === -Math.sign(flow.amountCents) && !told(s));
    const opened = others.filter((s) => s.before === 0);
    if (opened.reduce((sum, s) => sum + s.change, 0) >= DEPOSIT_SHOWS * size) {
      // Neither bank told of a move into a new account, which nets to nothing paid in.
      if (!flow.silent) for (const s of [flow, ...opened]) concerned.add(s.accountId);
      continue;
    }
    const own = rows.get(flow.accountId) ?? [];
    const mine = flowsOf.get(flow.accountId) ?? [];
    const silent = others.filter(
      (s) => s.before > 0 && s.amountCents >= SILENT_STEP * s.before && !marketMoved(own, mine, s),
    );
    const free = silent.filter((s) => !used.has(s));
    if (claim(free, size, used)) {
      const ends = free.filter((s) => used.has(s));
      const whole = ends.reduce((sum, s) => sum + s.amountCents, 0);
      // The bank of the receiving account may date the deposit after its balance shows it.
      const shown = closeBy(flow.accountId).find((s) => holds(s, flow.amountCents));
      if (flow.told && shown && shown.date < flow.date) redated.set(flow.told, shown.date);
      for (const { accountId, date, amountCents, before, change } of ends) {
        concerned.add(accountId).add(flow.accountId);
        // An emptied account already leaves with its balance.
        if (before + change === 0) continue;
        // With nothing reported, take the figure the market distorts less: the rise when the money
        // moved outweighs what was already there, and what left the other account when not.
        const part =
          flow.told || amountCents <= before
            ? Math.round((-flow.amountCents * amountCents) / whole)
            : change;
        moved.push({ accountId, date, amountCents: part, unreported: true });
      }
      continue;
    }
    for (const s of silent) {
      if (used.has(s)) continue;
      const large = s.amountCents >= SILENT_STEP * s.before;
      const alike = s.amountCents <= COMPARABLE * size && size <= COMPARABLE * s.amountCents;
      // What was paid in is in doubt on a looser match than the return is.
      const rough = DEPOSIT_SHOWS * s.amountCents <= size && DEPOSIT_SHOWS * size <= s.amountCents;
      // A large fall can be the moved part of a deposit that also holds new money.
      const part = large && s.change < 0 && DEPOSIT_SHOWS * s.amountCents <= size;
      if (rough || part || (large && alike)) concerned.add(s.accountId).add(flow.accountId);
      if (large && alike && s.before + s.change !== 0) unclear = true;
    }
  }
  return { concerned, moved, redated, unclear };
};
