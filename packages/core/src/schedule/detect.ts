import { addDays, daysBetween, monthOf } from "../dates.ts";
import type { Category, IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { median, SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays } from "./cadence.ts";
import { type Traits, traitsOf } from "./classify.ts";
import { withoutCopies } from "./home.ts";
import { namesOf, normalizePayee } from "./payee.ts";
import { aMonthApart, dueAfter, missedSince, type Rhythm, rhythmOf } from "./rhythm.ts";
import { amountClusters, type Series, STEADY_PERCENT, seriesOf } from "./series.ts";
import type { Cadence, ScheduleEntry } from "./types.ts";

export {
  amountClusters,
  groupSeries,
  STEADY_PERCENT,
} from "./series.ts";

const BILL_CODE = /^(RENT_AND_UTILITIES|LOAN_PAYMENTS|GENERAL_SERVICES_INSURANCE)/;
const LARGEST_SUBSCRIPTION_CENTS = 10_000;
const AMOUNTS_READ = 6;
const SAME_PRICE_PERCENT = 1;
const MEMBERSHIP_TIMES = 4;
const CHARGES_TO_TRUST_WEEKS = 8;
const OPENING_RUN = 4;
const TAIL_TO_TRUST = 3;
const EXTRA_SHARE = 4;
const SMALLEST_SWING = 0.4;
const LARGEST_SWING = 1.7;
const REPEATS_THAT_NAME_A_PRICE = 3;
const SHORTEST_GAP_DAYS = 20;
const LONGEST_GAP_DAYS = 75;
const HALF_YEAR_DAYS = 183;
const MOST_AMOUNTS_OF_A_BILL = 3;
const MOST_MISSED = 3;
const MONTHS_SIDE_BY_SIDE = 2;

export interface Found {
  entry: ScheduleEntry;
  why: string;
  since: IsoDate;
  until: IsoDate;
}

export interface Context {
  today: IsoDate;
  categories: Map<string, Category>;
  billCategories: Set<string>;
  storedPayees: Set<string>;
}

export const kindOf = (typical: number, steady: boolean, code: string): ScheduleEntry["kind"] => {
  if (typical > 0) return "paycheck";
  const small = Math.abs(typical) < LARGEST_SUBSCRIPTION_CENTS;
  return steady && small && !BILL_CODE.test(code) ? "subscription" : "bill";
};

const newPrice = (cents: number[]): number | null => {
  const latest = cents.at(-1) ?? 0;
  let from = cents.length - 1;
  while (from > 0 && within(cents[from - 1] as number, latest, SAME_PRICE_PERCENT)) from--;
  const before = cents.slice(Math.max(0, from - AMOUNTS_READ), from);
  const old = before.at(-1) ?? 0;
  const tail = before.slice(-3);
  const held = tail.every((c) => within(c, old, SAME_PRICE_PERCENT));
  return tail.length > 1 && held ? latest : null;
};

const amountOf = (series: Series) => {
  const all = series.days.map((d) => d.cents);
  const recent = all.slice(-AMOUNTS_READ);
  const typical = median(recent);
  const usual = recent.filter((c) => within(c, typical, STEADY_PERCENT));
  const changed = newPrice(all);
  if (changed !== null) return { steady: true, cents: changed };
  const steady = recent.length - usual.length <= (recent.length >= AMOUNTS_READ ? 1 : 0);
  return { steady, cents: steady ? (usual.at(-1) ?? typical) : typical };
};

interface Shape {
  cadence: Cadence;
  anchor: IsoDate;
  cents: number;
  steady: boolean;
  strong: boolean;
  why: string;
}

const SAYS_NO_BILLER =
  /^(withdrawal|check|cheque|transfer|payment|debit|purchase|deposit|mobile|zelle|venmo|paypal|cash app)\b/;

const changedPriceAtMostOnce = (cents: number[]) => {
  const changes = cents.flatMap((c, i) => (i > 0 && c !== cents[i - 1] ? [i] : []));
  const [at] = changes;
  if (at === undefined) return true;
  return (
    changes.length === 1 && within(cents[at] as number, cents[at - 1] as number, SETTLES_PERCENT)
  );
};

const clearlyOneBiller = ({ rows, days }: Series) =>
  days.length > 2 &&
  changedPriceAtMostOnce(days.map((d) => d.cents)) &&
  !SAYS_NO_BILLER.test(normalizePayee((rows.at(-1) as Transaction).merchant));

const canBeStrong = (series: Series) =>
  (series.rows[0]?.amountCents ?? 0) > 0 ||
  series.rows.some((t) => t.categoryId || t.providerCategory) ||
  clearlyOneBiller(series);

const found = (series: Series, shape: Shape): Found => {
  const latest = series.rows.at(-1) as Transaction;
  const filed = [...series.rows].reverse().find((t) => t.categoryId);
  return {
    why: shape.why,
    since: series.days[0]?.date ?? latest.date,
    until: series.days.at(-1)?.date ?? latest.date,
    entry: {
      id: "",
      kind: kindOf(shape.cents, shape.steady, latest.providerCategory ?? ""),
      name: latest.merchant,
      payees: [...new Set(series.rows.map(sourceMerchantOf))],
      categoryId: filed?.categoryId ?? null,
      accountId: latest.accountId,
      amountCents: shape.cents,
      amountVaries: !shape.steady,
      amountFrom: null,
      cadence: shape.cadence,
      anchor: shape.anchor,
      endsOn: null,
      state: "suggested",
      strength: shape.strong && canBeStrong(series) ? "strong" : "weak",
      dismissedEdits: [],
    },
  };
};

const isLong = (cadence: Cadence) => cadence.every === "month" && cadence.interval >= 3;

const isMonthly = (cadence: Cadence) =>
  (cadence.every === "month" && cadence.interval === 1) ||
  (cadence.every === "week" && cadence.interval === 4);

const usualDays = (series: Series, income: boolean): Series["days"] => {
  if (!income) return series.days;
  const usual = median(series.days.map((d) => d.cents));
  const near = series.days.filter((d) => within(d.cents, usual, SETTLES_PERCENT));
  return near.length * 3 >= series.days.length * 2 ? near : series.days;
};

const clockwork = (series: Series) => {
  const cents = series.days.slice(-CHARGES_TO_TRUST_WEEKS).map((d) => d.cents);
  return cents.length === CHARGES_TO_TRUST_WEEKS && new Set(cents).size === 1;
};

const isSparse = ({ days }: Series) => {
  const dates = days.map((d) => d.date).sort();
  const close = dates.filter(
    (date, i) => i > 0 && daysBetween(dates[i - 1] as IsoDate, date) < SHORTEST_GAP_DAYS,
  );
  return close.length <= 1;
};

const couldBePlain = (series: Series) => isSparse(series) || clockwork(series);

const plainlyRegular = (series: Series, fit: Rhythm, steady: boolean) => {
  const all = fit.matched === fit.dates;
  if (fit.cadence.every === "week") return all && clockwork(series);
  const clean = all || (fit.dates - fit.matched === 1 && fit.matched > 3);
  return steady && isSparse(series) && clean && isMonthly(fit.cadence);
};

const afterAnEarlyPayment = (series: Series, fit: Rhythm, cents: number): IsoDate => {
  const latest = series.days.at(-1) as Series["days"][number];
  const early = daysBetween(latest.date, fit.next);
  const share = latest.cents / cents;
  const paid = early > 0 && early < cycleDays(fit.cadence) / 2;
  return paid && share >= SMALLEST_SWING && share <= LARGEST_SWING
    ? dueAfter(fit.cadence, fit.next, latest.date)
    : fit.next;
};

const regular = (series: Series, traits: Traits, today: IsoDate): Found | null => {
  const income = traits.money === "pay";
  if (traits.money === "other" && !couldBePlain(series)) return null;
  const days = usualDays(series, income);
  const every = rhythmOf(
    series.days.map((d) => d.date),
    income,
  );
  const usual = () =>
    rhythmOf(
      days.map((d) => d.date),
      income,
    );
  const fit = every ?? (days.length === series.days.length ? null : usual());
  if (!fit) return null;
  const last = (every ? series.days : days).at(-1)?.date as IsoDate;
  if (missedSince(fit.cadence, fit.next, last, today) > MOST_MISSED) return null;
  const { steady, cents } = amountOf({ ...series, days });
  if (isLong(fit.cadence) && traits.money !== "bill") return null;
  if (traits.money === "other" && !plainlyRegular(series, fit, steady)) return null;
  const recent = daysBetween(last, today) <= cycleDays(fit.cadence) * 1.5;
  const signal = { pay: "income", bill: "bill code or category" }[traits.money as "pay" | "bill"];
  const why = [
    signal ?? "same amount",
    `${fit.matched} of ${fit.dates} recent dates fit`,
    ...(recent ? [] : [`nothing since ${last}`]),
  ].join(", ");
  const strong = recent && (steady || traits.money !== "other");
  const anchor = afterAnEarlyPayment(series, fit, cents);
  return found(series, { cadence: fit.cadence, anchor, cents, steady, strong, why });
};

const isOneInsuranceCharge = (series: Series, traits: Traits): Found | null => {
  const [first, second] = series.days;
  if (!first || second || !traits.insurance) return null;
  return found(series, {
    cadence: { every: "unknown" },
    anchor: first.date,
    cents: first.cents,
    steady: true,
    strong: false,
    why: "one insurance charge",
  });
};

const monthlyFrom = (last: IsoDate) => {
  const cadence: Cadence = { every: "month", interval: 1, day: Number(last.slice(8)) };
  return { cadence, anchor: dueAfter(cadence, last, last) };
};

const aboutMonthly = (series: Series, traits: Traits, today: IsoDate): Found | null => {
  if (traits.money !== "bill") return null;
  const once = isOneInsuranceCharge(series, traits);
  if (once) return once;
  const dates = series.days.map((d) => d.date);
  const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i] as IsoDate, d));
  const spaced = gaps.every((gap) => gap >= SHORTEST_GAP_DAYS && gap <= LONGEST_GAP_DAYS);
  const monthApart = dates.slice(1).some((d, i) => aMonthApart(dates[i] as IsoDate, d));
  const amounts = series.days.map((d) => d.cents);
  const alike = amounts.every((c) => within(c, median(amounts), STEADY_PERCENT));
  if (!spaced || !monthApart || !alike) return null;
  const { cadence, anchor } = monthlyFrom(dates.at(-1) as IsoDate);
  if (missedSince(cadence, anchor, dates.at(-1) as IsoDate, today) > MOST_MISSED) return null;
  return found(series, {
    cadence,
    anchor,
    ...amountOf(series),
    strong: false,
    why: "bill evidence, charges about a month apart",
  });
};

const openingRun = (series: Series): number => {
  let held = 1;
  while (held < series.days.length) {
    const [before, now] = series.days.slice(held - 1, held + 1) as [
      Series["days"][number],
      Series["days"][number],
    ];
    if (before.cents !== now.cents || !aMonthApart(before.date, now.date)) break;
    held++;
  }
  return held >= OPENING_RUN ? held : 0;
};

const gaveUpItsPrice = (series: Series, today: IsoDate): Found | null => {
  const held = openingRun(series);
  if (!held) return null;
  const { date: end, cents: old } = series.days[held - 1] as Series["days"][number];
  const tail = series.days.slice(held);
  const lately = tail.filter((d) => daysBetween(d.date, today) <= HALF_YEAR_DAYS);
  const typical = median(tail.map((d) => d.cents));
  const cents = median(
    tail.map((d) => d.cents).filter((c) => Math.abs(c) * EXTRA_SHARE >= Math.abs(typical)),
  );
  const moved = tail.every((d) => !within(d.cents, old, SETTLES_PERCENT));
  const settledAgain = tail.every((d) => within(d.cents, cents, STEADY_PERCENT));
  const months = new Set(lately.map((d) => d.date.slice(0, 7)));
  if (tail.length < TAIL_TO_TRUST || !moved || settledAgain) return null;
  if (lately.length > months.size * 2) return null;
  const last = tail.at(-1)?.date as IsoDate;
  const { cadence, anchor } = monthlyFrom(last);
  if (missedSince(cadence, anchor, last, today) > MOST_MISSED) return null;
  return found(series, {
    cadence,
    anchor,
    cents,
    steady: false,
    strong: false,
    why: `same amount monthly until ${end}, irregular since`,
  });
};

const leavesOnlyExtras = (series: Series, own: Transaction[]): boolean => {
  const months = new Set(own.map((t) => monthOf(t.date)));
  const price = median(own.map((t) => t.amountCents));
  return series.rows.every((t) => {
    const share = t.amountCents / price;
    return months.has(monthOf(t.date)) || share < SMALLEST_SWING || share > LARGEST_SWING;
  });
};

const itsOwnCharges = (series: Series): Series[] => {
  const counts = new Map<number, number>();
  for (const { cents } of series.days) counts.set(cents, (counts.get(cents) ?? 0) + 1);
  const [usual, times] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const exact = times >= REPEATS_THAT_NAME_A_PRICE && times * 2 >= series.days.length;
  const typical = median(series.days.map((d) => d.cents));
  const prices = [...(exact ? [usual] : []), typical];
  return prices.flatMap((price) => {
    const rows = series.rows.filter((t) => within(t.amountCents, price, SETTLES_PERCENT));
    return rows.length > 1 && rows.length < series.rows.length && leavesOnlyExtras(series, rows)
      ? [seriesOf(series.payee, rows)]
      : [];
  });
};

const sideBySide = (parts: Series[]): boolean =>
  parts.every((a, i) =>
    parts.slice(i + 1).every((b) => {
      const months = new Set(a.days.map((d) => d.date.slice(0, 7)));
      const shared = new Set(
        b.days.map((d) => d.date.slice(0, 7)).filter((month) => months.has(month)),
      );
      return shared.size >= MONTHS_SIDE_BY_SIDE;
    }),
  );

const membership = (series: Series, today: IsoDate): Found[] => {
  const byCents = new Map<number, Transaction[]>();
  for (const t of series.rows) {
    byCents.set(t.amountCents, [...(byCents.get(t.amountCents) ?? []), t]);
  }
  const prices = [...byCents.values()]
    .filter((rows) => rows.length >= MEMBERSHIP_TIMES)
    .map((rows) => seriesOf(series.payee, rows))
    .sort((a, b) => (b.days.at(-1)?.date ?? "").localeCompare(a.days.at(-1)?.date ?? ""));
  const current = sideBySide(prices) ? prices : prices.slice(0, 1);
  return current.flatMap((own) => {
    if (!isSparse(own)) return [];
    const fit = rhythmOf(
      own.days.map((d) => d.date),
      false,
    );
    const last = own.days.at(-1)?.date as IsoDate;
    if (!fit || !isMonthly(fit.cadence)) return [];
    if (missedSince(fit.cadence, fit.next, last, today) > MOST_MISSED) return [];
    return [
      found(own, {
        cadence: fit.cadence,
        anchor: fit.next,
        cents: own.rows[0]?.amountCents ?? 0,
        steady: true,
        strong: daysBetween(last, today) <= cycleDays(fit.cadence) * 1.5,
        why: `same amount ${own.rows.length} times on a monthly date`,
      }),
    ];
  });
};

const billsOfOnePayer = (series: Series, traits: Traits, today: IsoDate): Found[] => {
  const amounts = amountClusters(series);
  const clusters = amounts.filter((c) => c.days.length > 2);
  const covered = clusters.reduce((sum, c) => sum + c.rows.length, 0);
  const mostly = traits.money === "bill" || covered * 5 >= series.rows.length * 4;
  const few = clusters.length > 1 && clusters.length <= MOST_AMOUNTS_OF_A_BILL;
  if (few && mostly && sideBySide(clusters)) {
    const parts = clusters.map((c) => regular(c, traits, today)).filter((p) => p !== null);
    if (parts.length === clusters.length) return parts;
  }
  const lastOf = (part: Series) => part.days.at(-1)?.date ?? "";
  const [newest] = [...amounts].sort((a, b) => lastOf(b).localeCompare(lastOf(a)));
  const trimmed = () => {
    const own = itsOwnCharges(series)
      .map((charges) => regular(charges, traits, today))
      .filter((one) => one !== null);
    return own.find((one) => !one.entry.amountVaries) ?? own[0];
  };
  const whole = regular(series, traits, today);
  const one =
    gaveUpItsPrice(series, today) ??
    (whole && !whole.entry.amountVaries ? whole : null) ??
    (traits.money === "bill" ? trimmed() : null) ??
    whole ??
    (newest && newest.days.length > 2 && amounts.length > 1
      ? regular(newest, traits, today)
      : null) ??
    [series, ...itsOwnCharges(series)]
      .map((own) => aboutMonthly(own, traits, today))
      .find((own) => own !== null);
  return one ? [one] : [];
};

const lately = (series: Series, traits: Traits, today: IsoDate): Found[] | null => {
  if (traits.money !== "bill") return null;
  const from = addDays(today, -HALF_YEAR_DAYS);
  const rows = series.rows.filter((t) => t.date >= from);
  if (rows.length === series.rows.length) return null;
  const recent = seriesOf(series.payee, rows);
  const found = rows.length ? billsOfOnePayer(recent, traits, today) : [];
  const since = series.days[0]?.date as IsoDate;
  const shortCycle = found.every(
    ({ entry }) => entry.cadence.every !== "unknown" && !isLong(entry.cadence),
  );
  return found.length && shortCycle ? found.map((one) => ({ ...one, since })) : null;
};

const entriesOf = (series: Series, context: Context): Found[] => {
  const { today, categories, billCategories, storedPayees } = context;
  const mine = series.rows.some((t) => namesOf(t).some((name) => storedPayees.has(name)));
  const traits = traitsOf(series.rows, categories, billCategories, mine);
  if (traits.money === "never") return [];
  if (traits.money === "everyday") return membership(series, today);
  if (traits.money === "pay") {
    const pay = series.days.length > 2 ? regular(series, traits, today) : null;
    return pay ? [pay] : [];
  }
  const once =
    traits.money === "bill" ? seriesOf(series.payee, withoutCopies(series.rows, 1)) : series;
  const bills = lately(once, traits, today) ?? billsOfOnePayer(once, traits, today);
  return bills.length || traits.money === "bill" ? bills : membership(series, today);
};

const calledBy = (name: string, one: Found): Found => {
  const own = one.entry.payees.find((p) => normalizePayee(p) === normalizePayee(name));
  const payees = own
    ? [own, ...one.entry.payees.filter((p) => p !== own)]
    : [name, ...one.entry.payees];
  return { ...one, entry: { ...one.entry, name, payees } };
};

export const detect = (series: Series, context: Context): Found[] => {
  const found = entriesOf(series, context);
  const { name } = series;
  return name ? found.map((one) => calledBy(name, one)) : found;
};
