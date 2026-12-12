import { describe, expect, it } from "vitest";
import { account, category, emptySnapshot, tx, withSnapshot } from "../insights/testkit.ts";
import { suggestPaybacks } from "./paybacks.ts";

const categories = [category({ id: "food" }), category({ id: "pay", kind: "income" })];
const accounts = [
  account({ id: "chk" }),
  account({ id: "venmo", institution: "Venmo", subtype: "p2p" }),
];

const charge = (id: string, date: string, cents = -10000) =>
  tx({ id, accountId: "chk", date, amountCents: cents, categoryId: "food" });
const payback = (id: string, date: string, over = {}) =>
  tx({ id, accountId: "venmo", date, amountCents: 2500, ...over });

const snap = (transactions: ReturnType<typeof tx>[], extra = {}) =>
  withSnapshot({ accounts, categories, transactions, ...extra });

describe("suggestPaybacks", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(suggestPaybacks(emptySnapshot())).toEqual([]);
  });

  it("suggests an inflow from a P2P account after a larger charge", () => {
    expect(suggestPaybacks(snap([charge("c", "2026-12-01"), payback("p", "2026-12-04")]))).toEqual([
      { id: "payback:c:p", chargeId: "c", paybackId: "p", confirmed: false },
    ]);
  });

  it("matches Zelle, Cash App and PayPal by institution or subtype", () => {
    for (const institution of ["Zelle", "Cash App", "PayPal"]) {
      const accountsWith = [account({ id: "chk" }), account({ id: "venmo", institution })];
      const result = suggestPaybacks(
        snap([charge("c", "2026-12-01"), payback("p", "2026-12-04")], { accounts: accountsWith }),
      );
      expect(result).toHaveLength(1);
    }
  });

  it("accepts a TRANSFER_IN provider category", () => {
    const viaBank = payback("p", "2026-12-04", {
      accountId: "chk",
      providerCategory: "TRANSFER_IN_OTHER",
    });
    expect(suggestPaybacks(snap([charge("c", "2026-12-01"), viaBank]))).toHaveLength(1);
  });

  it("ignores inflows that are not from a person", () => {
    const plain = payback("p", "2026-12-04", { accountId: "chk" });
    expect(suggestPaybacks(snap([charge("c", "2026-12-01"), plain]))).toEqual([]);
  });

  it("allows 14 days after and not 15", () => {
    expect(
      suggestPaybacks(snap([charge("c", "2026-12-01"), payback("p", "2026-12-15")])),
    ).toHaveLength(1);
    expect(suggestPaybacks(snap([charge("c", "2026-12-01"), payback("p", "2026-12-16")]))).toEqual(
      [],
    );
  });

  it("allows a payback 5 days before the posted charge and not 6", () => {
    expect(
      suggestPaybacks(snap([charge("c", "2026-12-08"), payback("p", "2026-12-05")])),
    ).toHaveLength(1);
    expect(
      suggestPaybacks(snap([charge("c", "2026-12-08"), payback("p", "2026-12-03")])),
    ).toHaveLength(1);
    expect(suggestPaybacks(snap([charge("c", "2026-12-08"), payback("p", "2026-12-02")]))).toEqual(
      [],
    );
  });

  it("suggests once the charge posts in a later sync", () => {
    const pending = charge("c-pending", "2026-12-05");
    const early = payback("p", "2026-12-05");
    expect(suggestPaybacks(snap([{ ...pending, pending: true }, early]))).toEqual([]);
    expect(suggestPaybacks(snap([charge("c", "2026-12-08"), early]))).toEqual([
      { id: "payback:c:p", chargeId: "c", paybackId: "p", confirmed: false },
    ]);
  });

  it("prefers the nearer charge whichever side it falls on", () => {
    const result = suggestPaybacks(
      snap([
        charge("before", "2026-12-01"),
        charge("after", "2026-12-11"),
        payback("p", "2026-12-10"),
      ]),
    );
    expect(result[0]?.chargeId).toBe("after");
  });

  it("allows the same day", () => {
    expect(
      suggestPaybacks(snap([charge("c", "2026-12-01"), payback("p", "2026-12-01")])),
    ).toHaveLength(1);
  });

  it("needs a larger charge", () => {
    const big = payback("p", "2026-12-04", { amountCents: 10000 });
    expect(suggestPaybacks(snap([charge("c", "2026-12-01"), big]))).toEqual([]);
  });

  it("only considers expense-category charges and settled rows", () => {
    const uncategorized = tx({
      id: "u",
      accountId: "chk",
      date: "2026-12-01",
      amountCents: -10000,
    });
    expect(suggestPaybacks(snap([uncategorized, payback("p", "2026-12-04")]))).toEqual([]);
    const pending = payback("p", "2026-12-04", { pending: true });
    expect(suggestPaybacks(snap([charge("c", "2026-12-01"), pending]))).toEqual([]);
  });

  it("picks one charge per payback, favoring a clean fraction", () => {
    const result = suggestPaybacks(
      snap([
        charge("odd", "2026-12-02", -7000),
        charge("quarter", "2026-12-01"),
        payback("p", "2026-12-03"),
      ]),
    );
    expect(result.map((r) => r.chargeId)).toEqual(["quarter"]);
  });

  it("favors the closer date when amounts tie", () => {
    const result = suggestPaybacks(
      snap([charge("old", "2026-12-01"), charge("new", "2026-12-05"), payback("p", "2026-12-06")]),
    );
    expect(result.map((r) => r.chargeId)).toEqual(["new"]);
  });

  it("skips paybacks that already have a confirmed link", () => {
    const links = [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }];
    const result = suggestPaybacks(
      snap([charge("c", "2026-12-01"), charge("d", "2026-12-02"), payback("p", "2026-12-04")], {
        paybackLinks: links,
      }),
    );
    expect(result).toEqual([]);
  });

  it("stops when confirmed paybacks already cover the charge", () => {
    const links = [{ id: "l", chargeId: "c", paybackId: "p1", confirmed: true }];
    const result = suggestPaybacks(
      snap(
        [
          charge("c", "2026-12-01"),
          payback("p1", "2026-12-03", { amountCents: 9000 }),
          payback("p2", "2026-12-04", { amountCents: 2500 }),
        ],
        { paybackLinks: links },
      ),
    );
    expect(result).toEqual([]);
  });

  it("never suggests more paybacks to one charge than its amount covers", () => {
    const four = ["p1", "p2", "p3", "p4"].map((id) =>
      payback(id, "2026-12-03", { amountCents: 3000 }),
    );
    const one = suggestPaybacks(snap([charge("c", "2026-12-01"), ...four]));
    expect(one.filter((l) => l.chargeId === "c")).toHaveLength(3);
    const two = suggestPaybacks(
      snap([charge("c", "2026-12-01"), charge("d", "2026-12-02"), ...four]),
    );
    expect(two).toHaveLength(4);
    expect(two.filter((l) => l.chargeId === "c").length).toBeLessThanOrEqual(3);
  });
  it("prefers a charge in the payback's category over a closer one in another", () => {
    const categoriesWithFun = [...categories, category({ id: "fun" })];
    const near = tx({
      id: "near",
      accountId: "chk",
      date: "2026-12-05",
      amountCents: -10000,
      categoryId: "fun",
    });
    const result = suggestPaybacks(
      snap(
        [charge("same", "2026-12-01"), near, payback("p", "2026-12-06", { categoryId: "food" })],
        {
          categories: categoriesWithFun,
        },
      ),
    );
    expect(result.map((l) => l.chargeId)).toEqual(["same"]);
  });

  it("uses another category only when no charge in the payback's category fits", () => {
    const categoriesWithFun = [...categories, category({ id: "fun" })];
    const other = tx({
      id: "other",
      accountId: "chk",
      date: "2026-12-05",
      amountCents: -10000,
      categoryId: "fun",
    });
    const tooSmall = charge("small", "2026-12-04", -2000);
    const result = suggestPaybacks(
      snap([tooSmall, other, payback("p", "2026-12-06", { categoryId: "food" })], {
        categories: categoriesWithFun,
      }),
    );
    expect(result.map((l) => l.chargeId)).toEqual(["other"]);
  });
});
