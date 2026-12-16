import fc from "fast-check";
import { addDays, monthOf } from "../dates.ts";
import type {
  Account,
  BudgetLine,
  Category,
  PaybackLink,
  Snapshot,
  SplitLine,
  Transaction,
  TransferPair,
} from "../domain.ts";

const SEED = 20261216;

export const holds = <T>(
  arbitrary: fc.Arbitrary<T>,
  predicate: (value: T) => void,
  numRuns = 300,
) => fc.assert(fc.property(arbitrary, predicate), { seed: SEED, numRuns });

const BOUNDARIES = [
  "2023-12-31",
  "2024-01-01",
  "2024-02-28",
  "2024-02-29",
  "2024-03-01",
  "2024-12-31",
  "2025-01-01",
  "2025-02-28",
  "2025-03-01",
  "2025-06-30",
  "2025-07-01",
];

const START = "2023-12-01";
const SPAN_DAYS = 120;

export const dateArb: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constantFrom(...BOUNDARIES), weight: 1 },
  { arbitrary: fc.integer({ min: 0, max: SPAN_DAYS }).map((n) => addDays(START, n)), weight: 2 },
);

const monthArb: fc.Arbitrary<string> = dateArb.map(monthOf);

const category = (over: Partial<Category> & { id: string }): Category => ({
  name: over.id,
  group: "Living",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
  ...over,
});

export const CATEGORIES: Category[] = [
  category({ id: "food" }),
  category({ id: "fun", group: "Leisure", rollover: true }),
  category({ id: "rent", variability: "fixed", group: "Home" }),
  category({ id: "gifts", variability: "non_monthly", group: "Leisure" }),
  category({ id: "travel", group: "Leisure" }),
  category({ id: "health" }),
  category({ id: "pay", kind: "income", variability: null, group: "Income" }),
  category({ id: "moves", kind: "transfer", variability: null, group: "Transfers" }),
];

const SPEND_IDS = ["food", "fun", "rent", "gifts", "travel", "health"];
const CATEGORY_IDS = [...SPEND_IDS, "pay", "moves", "gone", null];

const ACCOUNT_IDS = ["a0", "a1", "a2", "a3"];

const accountArb = (id: string): fc.Arbitrary<Account> =>
  fc
    .record({
      type: fc.constantFrom("cash", "credit", "investment", "loan", "other"),
      balanceCents: fc.integer({ min: -5_000_000, max: 5_000_000 }),
      closed: fc.boolean(),
      hidden: fc.boolean(),
    })
    .map(({ type, balanceCents, closed, hidden }) => ({
      id,
      source: "manual",
      externalId: id,
      name: `Account ${id}`,
      institution: "Synthetic Bank",
      type,
      subtype: type,
      balanceCents,
      updatedAt: "2025-01-01T00:00:00Z",
      ...(closed ? { closedOn: "2024-06-01" } : {}),
      ...(hidden ? { hidden: true } : {}),
    }));

export const accountsArb: fc.Arbitrary<Account[]> = fc
  .subarray(ACCOUNT_IDS, { minLength: 1 })
  .chain((ids) => fc.tuple(...ids.map(accountArb)));

const centsArb = fc.oneof(
  fc.integer({ min: 1, max: 30_000 }),
  fc.constantFrom(1, 49, 50, 51, 99, 100, 149, 150, 151, 250, 350),
);

const signedCentsArb = fc.tuple(centsArb, fc.boolean()).map(([c, out]) => (out ? -c : c));

export const splitsOf = (amountCents: number, cuts: number[]): SplitLine[] | undefined => {
  const size = Math.abs(amountCents);
  const points = [...new Set(cuts.map((c) => 1 + (c % Math.max(1, size - 1))))]
    .filter((p) => p > 0 && p < size)
    .sort((a, b) => a - b);
  if (points.length === 0) return undefined;
  const sign = Math.sign(amountCents);
  const bounds = [0, ...points, size];
  return bounds.slice(1).map((end, i) => ({
    categoryId: CATEGORY_IDS[(end + i) % CATEGORY_IDS.length] ?? null,
    amountCents: sign * (end - (bounds[i] ?? 0)),
  }));
};

const PROVIDER = [
  undefined,
  undefined,
  undefined,
  "TRANSFER_IN_ACCOUNT_TRANSFER",
  "TRANSFER_OUT_ACCOUNT_TRANSFER",
  "TRANSFER_OUT_VENMO",
];

const rowArb = fc.record({
  accountId: fc.constantFrom(...ACCOUNT_IDS),
  date: dateArb,
  amountCents: signedCentsArb,
  categoryId: fc.constantFrom(...CATEGORY_IDS),
  pending: fc.constantFrom(false, false, false, true),
  countAsSpending: fc.constantFrom(undefined, undefined, undefined, false, true),
  provider: fc.constantFrom(...PROVIDER),
  splitCuts: fc.option(fc.array(fc.nat(), { minLength: 1, maxLength: 3 }), { freq: 3 }),
  twin: fc.option(fc.integer({ min: -1, max: 1 }), { freq: 4 }),
  merchant: fc.constantFrom("Shop", "Cafe", "Grocer", "Friend"),
});

type Row = typeof rowArb extends fc.Arbitrary<infer R> ? R : never;

const toTransactions = (rows: Row[]): Transaction[] =>
  rows.flatMap((r, i) => {
    const splits = r.splitCuts ? splitsOf(r.amountCents, r.splitCuts) : undefined;
    const base: Transaction = {
      id: `t${i}`,
      accountId: r.accountId,
      date: r.date,
      amountCents: r.amountCents,
      merchant: r.merchant,
      rawDescription: r.merchant.toUpperCase(),
      categoryId: r.categoryId,
      notes: "",
      pending: r.pending,
      reviewed: true,
      ...(r.countAsSpending === undefined ? {} : { countAsSpending: r.countAsSpending }),
      ...(r.provider ? { providerCategory: r.provider } : {}),
      ...(splits ? { splits } : {}),
    };
    if (r.twin === null) return [base];
    const posted = { ...base, pending: false };
    const pending = { ...base, id: `t${i}p`, pending: true, date: addDays(base.date, r.twin) };
    const { splits: _, ...plain } = pending;
    return [posted, plain];
  });

const transferArb = fc.record({
  out: fc.constantFrom(...ACCOUNT_IDS),
  into: fc.constantFrom(...ACCOUNT_IDS),
  date: dateArb,
  gap: fc.integer({ min: 0, max: 6 }),
  cents: centsArb,
  marked: fc.boolean(),
  confirmed: fc.boolean(),
});

const linkArb = fc.record({
  charge: fc.nat(),
  payback: fc.nat(),
  confirmed: fc.constantFrom(true, true, true, false),
});

const budgetArb = fc.record({
  month: monthArb,
  categoryId: fc.constantFrom(...SPEND_IDS),
  plannedCents: fc.integer({ min: 0, max: 100_000 }),
  rolloverCents: fc.integer({ min: -20_000, max: 20_000 }),
});

export interface Generated {
  snapshot: Snapshot;
  month: string;
  today: string;
}

const uniqueBudget = (lines: BudgetLine[]): BudgetLine[] => [
  ...new Map(lines.map((l) => [`${l.month}:${l.categoryId}`, l])).values(),
];

export const snapshotArb: fc.Arbitrary<Generated> = fc
  .record({
    accounts: accountsArb,
    rows: fc.array(rowArb, { maxLength: 30, size: "medium" }),
    transfers: fc.array(transferArb, { maxLength: 3 }),
    links: fc.array(linkArb, { maxLength: 4 }),
    budget: fc.array(budgetArb, { maxLength: 6 }),
    month: monthArb,
    monthPick: fc.option(fc.nat(), { freq: 4 }),
    today: dateArb,
  })
  .map(({ accounts, rows, transfers, links, budget, month: anyMonth, monthPick, today }) => {
    const plain = toTransactions(rows);
    const pairs: TransferPair[] = [];
    const moved = transfers.flatMap((m, i): Transaction[] => {
      const shared = {
        merchant: "Transfer",
        rawDescription: "TRANSFER",
        notes: "",
        pending: false,
        reviewed: true,
        categoryId: m.marked ? "moves" : null,
      };
      const outId = `m${i}o`;
      const inId = `m${i}i`;
      if (m.confirmed) pairs.push({ id: `p${i}`, outId, inId, confirmed: true });
      return [
        { ...shared, id: outId, accountId: m.out, date: m.date, amountCents: -m.cents },
        {
          ...shared,
          id: inId,
          accountId: m.into,
          date: addDays(m.date, m.gap),
          amountCents: m.cents,
        },
      ];
    });
    const charges = plain.filter((t) => t.amountCents < 0 && !t.pending);
    const credits = plain.filter((t) => t.amountCents > 0 && !t.pending);
    const paybackLinks: PaybackLink[] =
      charges.length > 0 && credits.length > 0
        ? [
            ...new Map(
              links.map((l, i) => {
                const chargeId = charges[l.charge % charges.length]?.id ?? "";
                const paybackId = credits[l.payback % credits.length]?.id ?? "";
                return [
                  `${chargeId}:${paybackId}`,
                  { id: `l${i}`, chargeId, paybackId, confirmed: l.confirmed },
                ];
              }),
            ).values(),
          ]
        : [];
    const picked = monthPick === null ? undefined : plain[monthPick % Math.max(1, plain.length)];
    const month = picked ? monthOf(picked.date) : anyMonth;
    return {
      month,
      today,
      snapshot: {
        asOf: today,
        accounts,
        categories: CATEGORIES,
        transactions: [...plain, ...moved],
        budget: uniqueBudget(budget),
        recurring: [],
        rules: [],
        holdings: [],
        transferPairs: pairs,
        paybackLinks,
      },
    };
  });

export const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
};
