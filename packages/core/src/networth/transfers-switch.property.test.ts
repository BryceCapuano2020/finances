import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const START = "2030-11-01";
const SWITCH = 4;
const LAST = 14;
const TODAY = addDays(START, LAST);
const day = (n: number) => addDays(START, n);
const days = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, n) => from + n);

const accountArb = fc.record({
  type: fc.constantFrom("cash" as const, "credit" as const, "investment" as const),
  opening: fc.integer({ min: -100_000, max: 100_000 }),
  wait: fc.integer({ min: 0, max: 6 }),
});
const chargeArb = fc.oneof(fc.constant(0), fc.integer({ min: -50_000, max: 50_000 }));
const moveArb = fc.record({
  from: fc.nat(3),
  to: fc.nat(3),
  cents: fc.integer({ min: 1, max: 50_000 }),
  sent: fc.oneof(
    fc.integer({ min: 0, max: LAST }),
    fc.integer({ min: SWITCH - 3, max: SWITCH + 3 }),
  ),
  travel: fc.integer({ min: 0, max: 3 }),
  spent: fc.tuple(chargeArb, chargeArb),
});
const shapeArb = fc.constantFrom(
  "linked only" as const,
  "imported total" as const,
  "matched copies" as const,
  "unmatched copies" as const,
);

const strayArb = fc.record({ of: fc.nat(3), closes: fc.integer({ min: 1, max: SWITCH }) });

const staleArb = fc.record({ of: fc.nat(3), on: fc.integer({ min: 0, max: LAST - 1 }) });
const crossingArb = fc.record({
  from: fc.nat(3),
  to: fc.nat(3),
  cents: fc.integer({ min: 1, max: 50_000 }),
  sent: fc.integer({ min: SWITCH - 3, max: SWITCH }),
  travel: fc.integer({ min: 0, max: 3 }),
  spent: fc.tuple(chargeArb, chargeArb),
});

const linked = (id: string, balanceCents: number, type: Account["type"]): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Example Bank",
  type,
  subtype: "",
  balanceCents,
  updatedAt: TODAY,
});

type Value<A> = A extends fc.Arbitrary<infer V> ? V : never;

interface Drawn {
  shape: Value<typeof shapeArb>;
  rows: Value<typeof accountArb>[];
  moves: Value<typeof moveArb>[];
  copiesReadSwitchDay: boolean;
  strays: Value<typeof strayArb>[];
  stale?: Value<typeof staleArb>[];
}

const build = ({ shape, rows, moves, copiesReadSwitchDay, strays, stale = [] }: Drawn) => {
  const switched = shape === "linked only" ? 0 : SWITCH;
  const household = rows.map((r, i) => ({
    ...r,
    id: `a${i}`,
    join: i === 0 || r.wait === 0 ? switched : switched + r.wait,
  }));
  const made = moves.flatMap((m) => {
    const [from, to] = [household[m.from], household[m.to]];
    if (!from || !to || from === to) return [];
    const later = from.join > switched || to.join > switched;
    const afterSwitch = later && shape !== "matched copies";
    const earliest = afterSwitch ? switched + 1 : Math.min(switched, 1);
    const sent = Math.max(m.sent, earliest);
    const arrived = Math.min(LAST, sent + m.travel);
    const out = { accountId: from.id, date: day(sent), cents: -m.cents };
    const into = { accountId: to.id, date: day(arrived), cents: m.cents };
    return [{ out, into, spent: m.spent }];
  });
  const transfers = made.map(({ out, into }) => ({ out, into }));
  const charges = made
    .flatMap(({ out, into, spent }) => [
      { ...out, cents: spent[0] },
      { ...into, cents: spent[1] },
    ])
    .filter((c) => c.cents !== 0);
  const legs = [...transfers.flatMap((t) => [t.out, t.into]), ...charges];
  const held = (id: string, opening: number, n: number) =>
    legs
      .filter((l) => l.accountId === id && l.date <= day(n))
      .reduce((sum, l) => sum + l.cents, opening);
  const read = (id: string, opening: number, n: number) => {
    const late = stale.some((s) => `a${s.of}` === id && s.on === n);
    const missed = transfers
      .flatMap((t) => [t.out, t.into])
      .filter((l) => late && l.accountId === id && l.date === day(n))
      .reduce((sum, l) => sum + l.cents, 0);
    return held(id, opening, n) - missed;
  };
  const first = household.filter((a) => a.join === switched);
  const imported: Account[] = [];
  const history: DatedBalance[] = [];
  const past = (id: string, name: string, type: Account["type"], cents: (n: number) => number) => {
    imported.push({
      ...linked(id, cents(switched - 1), type),
      source: "monarch",
      name,
      closedOn: day(switched),
    });
    history.push(
      ...days(0, copiesReadSwitchDay ? switched + 1 : switched).map((n) => ({
        accountId: id,
        date: day(n),
        balanceCents: cents(n),
      })),
    );
  };
  if (shape === "imported total")
    past("monarch:history-assets", "history", "other", (n) =>
      first.reduce((sum, a) => sum + held(a.id, a.opening, n), 0),
    );
  if (shape === "matched copies" || shape === "unmatched copies")
    for (const a of first)
      past(`monarch:${a.id}`, shape === "matched copies" ? a.id : `old ${a.id}`, a.type, (n) =>
        read(a.id, a.opening, n),
      );
  const unmatched = shape === "linked only" ? [] : strays;
  unmatched.forEach(({ of, closes }, n) => {
    const a = household[of % household.length];
    if (!a) return;
    const id = `monarch:stray${n}`;
    const cents = (at: number) => held(a.id, a.opening, at);
    imported.push({
      ...linked(id, cents(closes - 1), a.type),
      source: "monarch",
      closedOn: day(closes),
    });
    history.push(
      ...days(0, closes).map((at) => ({
        accountId: id,
        date: day(at),
        balanceCents: cents(at),
      })),
    );
  });
  const accounts = [
    ...imported,
    ...household.map((a) => linked(a.id, held(a.id, a.opening, LAST), a.type)),
  ];
  const balances = [
    ...history,
    ...household.flatMap((a) =>
      days(a.join, LAST + 1).map((n) => ({
        accountId: a.id,
        date: day(n),
        balanceCents: read(a.id, a.opening, n),
      })),
    ),
  ];
  const transactions = legs.map((l, n) => ({
    id: `t${n}`,
    accountId: l.accountId,
    date: l.date,
    amountCents: l.cents,
    merchant: "Transfer",
    rawDescription: "Transfer",
    categoryId: null,
    notes: "",
    pending: false,
    reviewed: true,
  }));
  return { accounts, balances, transactions, transfers, charges, household, switched, unmatched };
};

type Built = ReturnType<typeof build>;

const seriesOf = ({ accounts, balances, transactions, transfers }: Built, backfill: boolean) =>
  netWorthSeries({ accounts, balances, transactions, transfers }, START, TODAY, {
    backfill,
    liveEnd: true,
    perAccount: true,
  });

const changeOf = (built: Built, points: ReturnType<typeof seriesOf>) =>
  netWorthView(points, built.accounts, TODAY, "ALL", { whole: false }).changeCents;

const ordinary = (
  { household, switched, charges }: Built,
  shape: Drawn["shape"],
  backfill: boolean,
) => {
  const counts = (c: (typeof charges)[number]) => {
    const at = household.find((a) => a.id === c.accountId);
    if (!at || c.date <= day(0)) return false;
    if (at.join === switched) return shape !== "matched copies" || c.date !== day(switched);
    const drawnBack = backfill && at.type !== "investment";
    return c.date > day(drawnBack ? switched : at.join);
  };
  return charges.filter(counts).reduce((sum, c) => sum + c.cents, 0);
};

const neverMatched = (built: Built): Built => {
  const old: Account = {
    ...linked("monarch:never", 0, "cash"),
    source: "monarch",
    closedOn: day(1),
  };
  return {
    ...built,
    accounts: [old, ...built.accounts],
    balances: [{ accountId: old.id, date: day(0), balanceCents: 0 }, ...built.balances],
  };
};

type Legs = Built["transfers"][number]["out"][];

// A day's neighbours tell whether its balance was late, so a transfer landing on both of two
// late days can stay hidden.
const lateInARow = (stale: Value<typeof staleArb>[], legs: Legs) => {
  const lands = (of: number, on: number) =>
    legs.some((l) => l.accountId === `a${of}` && l.date === day(on));
  return stale.some(
    (s) =>
      lands(s.of, s.on) &&
      stale.some((t) => t.of === s.of && t.on === s.on + 1 && lands(t.of, t.on)),
  );
};

// Thousands of CPU-bound cases can outlast the default 5s on a loaded machine.
describe("own money moves across a switch from imported history", { timeout: 60_000 }, () => {
  it("leaves only the ordinary charges in the net worth change", () => {
    fc.assert(
      fc.property(
        shapeArb,
        fc.array(accountArb, { minLength: 2, maxLength: 4 }),
        fc.array(moveArb, { maxLength: 6 }),
        fc.boolean(),
        fc.boolean(),
        fc.array(strayArb, { maxLength: 2 }),
        (shape, rows, moves, backfill, copiesReadSwitchDay, strays) => {
          const built = build({ shape, rows, moves, copiesReadSwitchDay, strays });
          const points = seriesOf(built, backfill);
          const change = changeOf(built, points);
          if (built.unmatched.length > 0) {
            const settled = day(built.switched);
            const asMain = points.map((p) => ({
              ...p,
              ...(p.transfers
                ? {
                    transfers: p.transfers.filter(
                      (t) => t.out.date > settled || t.into.date > settled,
                    ),
                  }
                : {}),
            }));
            expect(change).toBe(changeOf(built, asMain));
            return;
          }
          expect(change).toBe(ordinary(built, shape, backfill));
        },
      ),
      { numRuns: 3000 },
    );
  });

  it("never gets a figure wrong that main gets right when balances are read late", () => {
    fc.assert(
      fc.property(
        fc.array(accountArb, { minLength: 2, maxLength: 4 }),
        fc.array(crossingArb, { minLength: 1, maxLength: 4 }),
        fc.boolean(),
        fc.boolean(),
        fc.array(staleArb, { maxLength: 3 }),
        (rows, moves, backfill, copiesReadSwitchDay, stale) => {
          const underWay = moves.flatMap((m) => {
            const arrived = Math.max(SWITCH, m.sent + m.travel);
            const receiverLater = m.to > 0 && (rows[m.to]?.wait ?? 0) > 0;
            if (receiverLater && arrived === SWITCH) return [];
            return [{ ...m, travel: arrived - m.sent }];
          });
          const shape = "matched copies" as const;
          const drawn = { shape, rows, copiesReadSwitchDay, stale, strays: [] };
          const built = build({ ...drawn, moves: underWay });
          const change = changeOf(built, seriesOf(built, backfill));
          const mainOf = (b: Built) => {
            const asMain = neverMatched(b);
            return changeOf(asMain, seriesOf(asMain, backfill));
          };
          const right = ordinary(built, shape, backfill);
          const main = mainOf(built);
          const allowed = [right, main];
          // Where main is wrong too, a move can be put right while the hidden late balance
          // still costs what it costs main. That must still be closer to right than main is.
          const legs = built.transfers.flatMap((t) => [t.out, t.into]);
          if (lateInARow(stale, legs)) {
            const onTime = build({ ...drawn, stale: [], moves: underWay });
            const late = right + main - mainOf(onTime);
            if (Math.abs(late - right) < Math.abs(main - right)) allowed.push(late);
          }
          expect(allowed).toContain(change);
        },
      ),
      { numRuns: 6000 },
    );
  });
});
