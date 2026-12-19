import { describe, expect, it } from "vitest";
import { dining, ledger } from "../budget/fixtures.ts";
import { account, category, tx } from "../insights/testkit.ts";
import { reviewQueue } from "./queue.ts";
import { unpairedPaybacks } from "./unpaired.ts";

const venmo = account({ id: "v", institution: "Venmo" });
const bank = account({ id: "a1", institution: "Test Bank" });
const food = category({ id: "food", name: "Restaurants", variability: "flexible" });
const pay = category({ id: "pay", name: "Paycheck", kind: "income" });

const charge = (id: string, date: string, cents: number) =>
  tx({ id, date, amountCents: -cents, merchant: "Harbor Ramen", categoryId: "food" });

const credit = (id: string, date: string, over = {}) =>
  tx({
    id,
    accountId: "v",
    date,
    amountCents: 4000,
    merchant: "Dana Brooks",
    rawDescription: "Dinner",
    reviewed: true,
    ...over,
  });

const snap = (transactions: ReturnType<typeof tx>[], over = {}) =>
  ledger({
    accounts: [venmo, bank],
    categories: [dining, food, pay],
    transactions,
    ...over,
  });

const ids = (s: ReturnType<typeof snap>, month = "2026-12") =>
  unpairedPaybacks(s, month).map((r) => r.transaction.id);

describe("unpairedPaybacks", () => {
  it("lists a reviewed person payment in the month, newest first then id", () => {
    const s = snap([
      credit("a", "2026-12-03"),
      credit("c", "2026-12-09"),
      credit("b", "2026-12-09"),
    ]);
    expect(ids(s)).toEqual(["c", "b", "a"]);
  });

  it("skips other months, pending rows, income categories and linked paybacks", () => {
    const s = snap(
      [
        credit("nov", "2026-11-30"),
        credit("pending", "2026-12-04", { pending: true }),
        credit("income", "2026-12-04", { categoryId: "pay" }),
        credit("linked", "2026-12-05"),
        credit("open", "2026-12-06"),
      ],
      { paybackLinks: [{ id: "l", chargeId: "x", paybackId: "linked", confirmed: true }] },
    );
    expect(ids(s)).toEqual(["open"]);
  });

  it("skips money out and rows that are not from a person", () => {
    const s = snap([
      credit("out", "2026-12-04", { amountCents: -4000 }),
      credit("shop", "2026-12-04", { accountId: "a1", merchant: "Paycheck Co" }),
      credit("p", "2026-12-04"),
    ]);
    expect(ids(s)).toEqual(["p"]);
  });

  it("names the person and the suggested charge, or none", () => {
    const s = snap([
      charge("c", "2026-12-02", 8000),
      credit("p", "2026-12-03"),
      credit("q", "2026-12-04", { amountCents: 1234 }),
    ]);
    const [q, p] = unpairedPaybacks(s, "2026-12");
    expect(p?.suggestion).toEqual({ chargeId: "c", paybackId: "p", memo: true });
    expect(p?.person).toBe("Dana Brooks");
    expect(q?.suggestion).toBeNull();
  });

  it("agrees with the review queue on the suggested charge", () => {
    const s = snap([
      charge("c", "2026-12-02", 8000),
      credit("p", "2026-12-03", { reviewed: false }),
    ]);
    const queued = reviewQueue(s).find((i) => i.transaction.id === "p");
    expect(unpairedPaybacks(s, "2026-12")[0]?.suggestion?.chargeId).toBe(queued?.match?.chargeId);
  });
});
