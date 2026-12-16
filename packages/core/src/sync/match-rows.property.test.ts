import { expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { matchRows } from "./match-rows.ts";
import type { MatchableRow } from "./types.ts";

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};

const row = (id: string, date: string, amount_cents: number, name: string): MatchableRow => ({
  id,
  date,
  amount_cents,
  merchant: name,
  raw_description: name.toUpperCase(),
  pending: false,
});

const world = (seed: number) => {
  const next = seeded(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const ingot: MatchableRow[] = [];
  const bank: MatchableRow[] = [];
  const groups = int(1, 3);
  for (let g = 0; g < groups; g++) {
    const cents = -(1_000 * (g + 1) * 3 + 100 * g);
    const count = int(2, 5);
    for (let i = 0; i < count; i++) {
      const date = addDays("2030-05-01", int(0, 9));
      const alike = next() < 0.3;
      ingot.push(row(`m${g}_${i}`, date, cents, alike ? "Harbor Fuel" : `Shop ${g}${i}`));
      bank.push(
        row(
          `p${g}_${i}`,
          addDays(date, int(0, 5)),
          cents,
          alike ? "HARBOR FUEL 8" : `TXN ${g}${i}`,
        ),
      );
    }
  }
  const bracket = (id: string, date: string) => [
    row(`m${id}`, date, -77_000, "Rent Bracket"),
    row(`p${id}`, date, -77_000, "RENT BRACKET"),
  ];
  const [a, b] = [bracket("lo", "2030-04-20"), bracket("hi", "2030-05-30")];
  return {
    ingot: [...ingot, a[0] as MatchableRow, b[0] as MatchableRow],
    bank: [...bank, a[1] as MatchableRow, b[1] as MatchableRow],
  };
};

it("pairs every twin and nothing else across seeded same-amount worlds", () => {
  const failures: string[] = [];
  for (let seed = 1; seed <= 400; seed++) {
    const { ingot, bank } = world(seed);
    const result = matchRows(bank, ingot);
    const pairs = [...result.sure, ...result.likely];
    const byId = new Map([...ingot, ...bank].map((r) => [r.id, r]));
    const missed = bank.length - pairs.length;
    const wrong = pairs.filter((p) => {
      const [x, y] = [byId.get(p.plaid_id), byId.get(p.monarch_id)];
      return !x || !y || x.amount_cents !== y.amount_cents;
    }).length;
    if (missed || wrong) failures.push(`seed ${seed}: missed ${missed}, wrong ${wrong}`);
  }
  expect(failures).toEqual([]);
});
