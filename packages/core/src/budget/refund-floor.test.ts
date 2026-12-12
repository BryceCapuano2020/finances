import { describe, expect, it } from "vitest";
import { category, tx } from "../insights/testkit.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { ledger } from "./fixtures.ts";
import { heroFigures } from "./hero.ts";
import { countedSpending } from "./spend.ts";

const usualPace = (snapshot: Parameters<typeof comparePeriod>[0], day: string) =>
  comparePeriod(snapshot, periodOf("month", day), day, "usual");

const misc = category({ id: "misc" });
const row = (id: string, date: string, amountCents: number, over = {}) =>
  tx({ id, date, amountCents, categoryId: "misc", ...over });

const deposit = [
  row("refund", "2026-12-02", 500000),
  row("out1", "2026-12-05", -250000),
  row("out2", "2026-12-06", -184750),
];
const snapshot = (transactions: ReturnType<typeof row>[]) =>
  ledger({ asOf: "2026-12-10", categories: [misc], transactions });

describe("a big refund floors its category at zero", () => {
  it("counts nothing when the outflows are smaller than the refund", () => {
    const s = snapshot(deposit);
    expect(usualPace(s, "2026-12-10").current.every((c) => c === 0)).toBe(true);
    const hero = heroFigures(s, "2026-12", "2026-12-10");
    expect(hero.spentCents).toBe(0);
    expect(hero.breakdown).toEqual([]);
    expect(countedSpending(s, "2026-12")).toEqual([]);
  });

  it("keeps spending that happened before the refund, then never goes negative", () => {
    const s = snapshot([
      row("o", "2026-12-01", -30000),
      row("refund", "2026-12-02", 500000),
      row("o2", "2026-12-03", -10000),
    ]);
    expect(usualPace(s, "2026-12-03").current).toEqual([0, 30000, 30000, 30000]);
  });

  it("uses a plain net when the refund is marked as spending", () => {
    const s = snapshot(
      deposit.map((t) => (t.id === "refund" ? { ...t, countAsSpending: true } : t)),
    );
    expect(heroFigures(s, "2026-12", "2026-12-10").spentCents).toBe(-65250);
  });

  it("drops only the refund when it is marked as not spending", () => {
    const s = snapshot(
      deposit.map((t) => (t.id === "refund" ? { ...t, countAsSpending: false } : t)),
    );
    expect(heroFigures(s, "2026-12", "2026-12-10").spentCents).toBe(434750);
  });

  it("leaves categories without a big refund untouched", () => {
    const s = snapshot([row("a", "2026-12-02", -5000), row("b", "2026-12-03", 1000)]);
    expect(heroFigures(s, "2026-12", "2026-12-10").spentCents).toBe(4000);
  });
});

describe("what counts as spending", () => {
  it("counts ATM withdrawals and skips person transfers", () => {
    const s = snapshot([
      row("atm", "2026-12-02", -4000, { providerCategory: "TRANSFER_OUT_WITHDRAWAL" }),
      row("friend", "2026-12-03", -9000, { providerCategory: "TRANSFER_OUT_OTHER_TRANSFER_OUT" }),
    ]);
    expect(countedSpending(s, "2026-12").map((t) => t.id)).toEqual(["atm"]);
  });
});
