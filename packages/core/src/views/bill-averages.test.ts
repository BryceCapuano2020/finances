import { describe, expect, it } from "vitest";
import { categoryAverages } from "../budget/averages.ts";
import { withoutBillMoney } from "../budget/bill-money.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { historyStart, windowed } from "../index.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import type { ScheduleEntry } from "../schedule/index.ts";

const TODAY = "2031-07-15";

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
};

const household = (seed: number): Snapshot => {
  const r = rng(seed + 7);
  const rows: Transaction[] = [];
  const links: NonNullable<Snapshot["paybackLinks"]> = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  const billCategory = r(3) === 0 ? "rent" : "food";
  const due = 1 + r(27);
  const count = 14 + r(17);
  for (let i = 0; i < count; i++) {
    const at = new Date(Date.UTC(2031, 6 - i, 1));
    const m = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}`;
    const paid = `${m}-${pad(Math.min(28, due + r(5)))}`;
    if (paid <= TODAY && r(8) !== 0) {
      const amount = r(4) === 0 ? 3400 : 3000;
      const id = `bill${i}`;
      const splits =
        r(5) === 0
          ? [
              { categoryId: "food", amountCents: -(amount - 500) },
              { categoryId: "fun", amountCents: -500 },
            ]
          : undefined;
      rows.push(
        tx({
          id,
          date: paid,
          amountCents: -amount,
          merchant: "Lantern Box",
          categoryId: "food",
          ...(splits ? { splits } : {}),
        }),
      );
      if (r(6) === 0) {
        rows.push(
          tx({
            id: `back${i}`,
            date: paid,
            amountCents: 1000 + r(3000),
            merchant: "Pal",
            categoryId: "food",
          }),
        );
        links.push({ id: `l${i}`, chargeId: id, paybackId: `back${i}`, confirmed: true });
      }
    }
    for (let k = 0; k < r(4); k++) {
      const date = `${m}-${pad(1 + r(27))}`;
      if (date <= TODAY)
        rows.push(
          tx({
            id: `s${i}-${k}`,
            date,
            amountCents: -(200 + r(9000)),
            merchant: `Shop ${r(3)}`,
            categoryId: r(3) === 0 ? "fun" : "food",
          }),
        );
    }
  }
  const bill = {
    id: "box",
    kind: "bill",
    name: "Lantern Box",
    payees: ["Lantern Box"],
    categoryId: billCategory,
    accountId: "a1",
    amountCents: -3000,
    amountVaries: r(2) === 0,
    amountFrom: null,
    cadence: { every: "month", interval: 1, day: due },
    anchor: `2028-01-${pad(due)}`,
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  } as unknown as ScheduleEntry;
  return {
    ...withSnapshot({
      asOf: TODAY,
      categories: ["food", "fun", "rent"].map((id) =>
        category({ id, variability: id === "rent" ? "fixed" : "flexible" }),
      ),
      transactions: rows.sort((a, b) => a.date.localeCompare(b.date)),
    }),
    schedule: [bill],
    paybackLinks: links,
  };
};

const load = (s: Snapshot): Snapshot =>
  JSON.parse(JSON.stringify(windowed(s, historyStart(TODAY))));
const averages = (s: Snapshot, month: string) =>
  categoryAverages(withoutBillMoney(s), month, TODAY);

describe("plan averages with a bill", () => {
  const paid = (rows: Transaction[], links: Snapshot["paybackLinks"] = []): Snapshot => ({
    ...household(1),
    categories: [category({ id: "food", variability: "flexible" })],
    transactions: rows,
    paybackLinks: links,
  });
  const food = (s: Snapshot, month: string) =>
    averages(s, month).find((a) => a.categoryId === "food")?.avgMonthCents;
  const lantern = (date: string) =>
    tx({ id: `b${date}`, date, amountCents: -3000, merchant: "Lantern Box", categoryId: "food" });
  const shop = (date: string, cents: number) =>
    tx({ id: `s${date}`, date, amountCents: -cents, merchant: "Shop", categoryId: "food" });
  const months = ["01", "02", "03", "04", "05", "06"].map((m) => `2031-${m}`);

  it("takes a payback off its bill before the bill is left out", () => {
    const rows = months.flatMap((m) => [lantern(`${m}-03`), shop(`${m}-12`, 5000)]);
    const backs = months.map((m) =>
      tx({ id: `p${m}`, date: `${m}-04`, amountCents: 3000, merchant: "Pal", categoryId: "food" }),
    );
    const links = months.map((m) => ({
      id: `l${m}`,
      chargeId: `b${m}-03`,
      paybackId: `p${m}`,
      confirmed: true,
    }));
    expect(food(paid([...rows, ...backs], links), "2031-07")).toBe(5000);
  });

  it("starts history at a month that holds only a bill", () => {
    const rows = [
      ...months.slice(0, 3).map((m) => lantern(`${m}-03`)),
      ...months.slice(3).flatMap((m) => [lantern(`${m}-03`), shop(`${m}-12`, 5000)]),
    ];
    expect(food(paid(rows), "2031-07")).toBe(2500);
  });

  it("reads older months the same loaded and in full", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const full = household(seed);
      const loaded = load(full);
      for (const month of ["2030-09", "2031-01", "2031-07"])
        expect([seed, month, averages(loaded, month)]).toEqual([
          seed,
          month,
          averages(full, month),
        ]);
    }
  });
});
