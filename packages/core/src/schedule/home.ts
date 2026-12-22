import { daysBetween } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { within } from "./amounts.ts";
import { carriersAmong, chargedInTheSameRounds, groupedWhere, payerOf, words } from "./payers.ts";
import { type Series, STEADY_PERCENT, seriesOf } from "./series.ts";

export const ONE_AT_A_TIME = /\brent\b|mortgage/i;
const COPY_DAYS = 1;
const HOME_CHARGES = 3;
const HOME_CHARGES_THAT_NAME_IT = 4;

const isImported = (t: Transaction) => t.providerCategory === undefined;

/** One payment listed twice: by the import and the bank, or by the payee and the sending bank. */
const isCopy = (a: Transaction, b: Transaction, carriers: Set<string>): boolean =>
  payerOf(a) === payerOf(b) ||
  isImported(a) !== isImported(b) ||
  carriers.has(payerOf(a)) ||
  carriers.has(payerOf(b));

export const withoutCopies = (rows: Transaction[], closest = 0): Transaction[] => {
  const carriers = carriersAmong(rows);
  return rows.filter(
    (t, i) =>
      !rows.slice(i + 1).some((o) => {
        const apart = daysBetween(t.date, o.date);
        const near = apart >= closest && apart <= COPY_DAYS;
        return near && o.amountCents === t.amountCents && isCopy(t, o, carriers);
      }),
  );
};

const nameOfHome = (all: Transaction[]): Transaction => {
  const rows = all.slice(-HOME_CHARGES_THAT_NAME_IT);
  const carriers = carriersAmong(rows);
  const names = [...new Set(rows.map(payerOf))];
  const said = rows.map((t) =>
    t.rawDescription
      .toLowerCase()
      .split(/[^\p{L}]+/u)
      .join(" "),
  );
  const score = (name: string) =>
    (carriers.has(name) ? 0 : rows.length) + said.filter((text) => text.includes(name)).length;
  const [best] = [...names].sort((a, b) => score(b) - score(a));
  return rows.findLast((t) => payerOf(t) === best) as Transaction;
};

/** Two people paid side by side are two rents, even at one price. */
const onePerPayee = (rows: Transaction[]): Transaction[][] => {
  const carriers = carriersAmong(rows);
  const paid = new Map<string, Transaction[]>();
  for (const t of rows) {
    if (carriers.has(payerOf(t))) continue;
    paid.set(payerOf(t), [...(paid.get(payerOf(t)) ?? []), t]);
  }
  const apart = (a: Transaction[], b: Transaction[]) => !chargedInTheSameRounds(a, b);
  const groups = groupedWhere([...paid], apart);
  if (groups.length < 2) return [rows];
  const size = (names: string[]) => names.reduce((n, name) => n + (paid.get(name)?.length ?? 0), 0);
  const largest = [...groups].sort((a, b) => size(b) - size(a))[0] as string[];
  const groupOf = (t: Transaction) => {
    if (!carriers.has(payerOf(t))) return groups.find((names) => names.includes(payerOf(t)));
    const text = words(t.rawDescription);
    return groups.find((names) => names.some((name) => text.includes(words(name)))) ?? largest;
  };
  return groups.map((names) => rows.filter((t) => groupOf(t) === names));
};

const oneAmountEach = (rows: Transaction[]): Transaction[][] => {
  const amounts: Transaction[][] = [];
  for (const t of rows) {
    const own = amounts.find((a) =>
      within(t.amountCents, (a[0] as Transaction).amountCents, STEADY_PERCENT),
    );
    if (own) own.push(t);
    else amounts.push([t]);
  }
  return amounts;
};

const isBesideTheRent = (own: Transaction[], all: Transaction[][]): boolean => {
  const [few, last] = [own.length < HOME_CHARGES, own.at(-1) as Transaction];
  return (
    few &&
    all.some(
      (other) =>
        other.length >= HOME_CHARGES &&
        other[0]?.categoryId === last.categoryId &&
        (other.at(-1) as Transaction).date > last.date,
    )
  );
};

/** Rent is one series per amount and payee, whoever the bank says it went to. */
export const homeSeries = (
  rows: Transaction[],
  categories: Map<string, { name: string }>,
): { homes: Series[]; rest: Transaction[] } => {
  const home = (t: Transaction) =>
    t.amountCents < 0 && ONE_AT_A_TIME.test(categories.get(t.categoryId ?? "")?.name ?? "");
  const amounts = oneAmountEach(rows.filter(home)).map((own) => withoutCopies(own));
  const homes = amounts
    .filter((own) => !isBesideTheRent(own, amounts))
    .flatMap(onePerPayee)
    .map((own) => {
      const named = nameOfHome(own);
      return { ...seriesOf(payerOf(named), own), name: named.merchant };
    });
  return { homes, rest: rows.filter((t) => !home(t)) };
};
