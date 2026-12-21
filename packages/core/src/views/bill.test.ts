import { describe, expect, it } from "vitest";
import { ledger } from "../budget/fixtures.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billStreamsFor, streamsToMark, withBillMark } from "../recurring/bill-marks.ts";
import { billView } from "./bill.ts";
import { billsCardFigures, billsView } from "./bills.ts";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

const snapshot = (payments: ReturnType<typeof tx>[] = []) =>
  ledger({
    asOf: day(15),
    categories: [
      category({ id: "net", name: "Internet", variability: "fixed" }),
      category({ id: "food", name: "Groceries", variability: "flexible" }),
    ],
    budget: [line({ categoryId: "net", plannedCents: 6000 })],
    recurring: [
      stream({
        id: "fiber|net",
        categoryId: "net",
        merchant: "Fiber Co",
        amountCents: -5550,
        lastDate: "2026-11-10",
        nextDate: day(10),
      }),
    ],
    transactions: payments,
  });

const paid = tx({
  id: "p1",
  categoryId: "net",
  merchant: "Fiber Co",
  amountCents: -5550,
  date: day(9),
});
const older = tx({
  id: "p0",
  categoryId: "net",
  merchant: "Fiber Co",
  amountCents: -5550,
  date: "2026-11-10",
});

describe("billView", () => {
  it("is upcoming before the due date and late after it", () => {
    expect(billView(snapshot(), "2026-12", day(5), "net")?.status).toBe("upcoming");
    expect(billView(snapshot(), "2026-12", day(15), "net")?.status).toBe("late");
  });

  it("gives the Bills card rows the same status as the bill", () => {
    const status = (today: string, payments: ReturnType<typeof tx>[] = []) =>
      billsView(snapshot(payments), "2026-12", today).rows.map((r) => r.status);
    expect(status(day(5))).toEqual(["upcoming"]);
    expect(status(day(15))).toEqual(["late"]);
    expect(status(day(15), [paid])).toEqual(["paid"]);
  });

  it("is paid once a matching charge lands, and shows what was paid", () => {
    const view = billView(snapshot([paid]), "2026-12", day(15), "net");
    expect(view).toMatchObject({ status: "paid", shownCents: 5600, dueDate: day(10) });
  });

  it("shows the plan while unpaid, and the exact plan for editing", () => {
    const view = billView(snapshot(), "2026-12", day(5), "net", { whole: false });
    expect(view).toMatchObject({ shownCents: 6000, editPlanCents: 6000, payee: "Fiber Co" });
  });

  it("lists recent payments newest first, with the stream keys to dismiss", () => {
    const view = billView(snapshot([older, paid]), "2026-12", day(15), "net", { whole: false });
    expect(view?.payments.map((p) => [p.id, p.shownCents])).toEqual([
      ["p1", 5550],
      ["p0", 5550],
    ]);
    expect(view?.streamIds).toEqual(["fiber|net"]);
  });

  it("is null for a category that is not a bill", () => {
    expect(billView(snapshot(), "2026-12", day(5), "food")).toBeNull();
    expect(billView(snapshot(), "2026-12", day(5), "missing")).toBeNull();
  });
});

describe("bills the owner marks", () => {
  const transit = category({ id: "transit", name: "Public transit", variability: "flexible" });
  const pass = stream({
    id: "metro|transit",
    categoryId: "transit",
    merchant: "Metro Pass",
    amountCents: -9000,
    lastDate: "2026-11-04",
    nextDate: day(4),
    confirmed: true,
  });
  const marked = (payments: ReturnType<typeof tx>[] = [], streams = [pass]) =>
    ledger({
      asOf: day(15),
      categories: [transit, category({ id: "rent", variability: "fixed" })],
      recurring: streams,
      transactions: payments,
    });

  it("puts a merchant marked as a bill on the Bills card whatever its category type", () => {
    const view = billsView(marked(), "2026-12", day(15), { whole: false });
    expect(view.rows).toMatchObject([
      { id: "metro|transit", name: "Metro Pass", dueDate: day(4), paid: false, shownCents: 9000 },
    ]);
    expect(view.leftCents).toBe(9000);
  });

  it("marks it paid by its own charge", () => {
    const paidPass = tx({
      id: "p",
      categoryId: "transit",
      merchant: "Metro Pass",
      amountCents: -9000,
      date: day(4),
    });
    const view = billsView(marked([paidPass]), "2026-12", day(15), { whole: false });
    expect(view.rows[0]).toMatchObject({ paid: true, paidCents: 9000 });
    expect(view.leftCents).toBe(0);
  });

  it("adds marked bills to the Bills card's paid and total figures", () => {
    const view = billsView(marked(), "2026-12", day(15), { whole: false });
    expect(billsCardFigures({ spentCents: 100000, plannedCents: 150000 }, view)).toEqual({
      paidCents: 100000,
      totalCents: 159000,
    });
  });

  it.each([
    ["overspent", 50000, 10000, 10000],
    ["unplanned", 30000, 0, 0],
    ["partly paid", 4000, 10000, 4000],
    ["unpaid", 0, 10000, 0],
  ])("keeps paid within total when a Fixed category is %s", (_, spentCents, plannedCents, paid) => {
    const view = billsView(marked(), "2026-12", day(15), { whole: false });
    const figures = billsCardFigures({ spentCents, plannedCents }, view);
    expect(figures.paidCents).toBeLessThanOrEqual(figures.totalCents);
    expect(figures).toEqual({ paidCents: paid, totalCents: plannedCents + 9000 });
  });

  it("counts overspend per category, so an unpaid bill still shows as left", () => {
    const view = billsView(marked(), "2026-12", day(15), { whole: false });
    const rows = [
      { spentCents: 120000, planCents: 100000 },
      { spentCents: 0, planCents: 10000 },
    ];
    expect(billsCardFigures({ spentCents: 120000, plannedCents: 110000, rows }, view)).toEqual({
      paidCents: 100000,
      totalCents: 119000,
    });
  });

  it("leaves out a stream that was only detected, not marked", () => {
    const { confirmed: _, ...detected } = pass;
    expect(billsView(marked([], [detected]), "2026-12", day(15)).rows).toEqual([]);
  });

  it("opens the marked bill by its stream key", () => {
    const view = billView(marked(), "2026-12", day(15), "metro|transit", { whole: false });
    expect(view).toMatchObject({ name: "Metro Pass", payee: "Metro Pass", marked: true });
    expect(view?.streamIds).toEqual(["metro|transit"]);
  });
});

describe("Not a bill on an inferred bill", () => {
  const gym = category({ id: "gym", name: "Gym", variability: "fixed" });
  const charges = ["2026-09", "2026-10", "2026-11"].map((m) =>
    tx({
      id: `g-${m}`,
      categoryId: "gym",
      merchant: "Iron Gym",
      amountCents: -4000,
      date: `${m}-03`,
    }),
  );
  const inferred = ledger({ asOf: day(15), categories: [gym], transactions: charges });

  it("offers the inferred stream to dismiss", () => {
    expect(billView(inferred, "2026-12", day(15), "gym")?.streamIds).toEqual(["inferred-gym"]);
  });

  it("stops inferring it once the rejection is recorded", () => {
    const dismissed = withBillMark(
      inferred,
      billStreamsFor(inferred, day(15), "gym", false),
      false,
    );
    expect(billsView(dismissed, "2026-12", day(15)).rows).toEqual([]);
    const back = withBillMark(dismissed, billStreamsFor(dismissed, day(15), "gym", true), true);
    expect(back.recurring).toEqual([]);
    expect(billsView(back, "2026-12", day(15)).rows.map((r) => r.id)).toEqual(["gym"]);
  });
});

describe("streamsToMark", () => {
  const charge = tx({
    id: "c",
    categoryId: "net",
    merchant: "Fiber Co",
    amountCents: -5550,
    date: day(9),
  });
  it("makes a stream from a charge to add, and finds the existing one to dismiss", () => {
    expect(streamsToMark(snapshot(), day(15), { charge }, true).map((s) => s.id)).toEqual([
      "fiber co|net",
    ]);
    expect(streamsToMark(snapshot(), day(15), { charge }, false)).toEqual([]);
    expect(streamsToMark(snapshot(), day(15), { billId: "net" }, false).map((s) => s.id)).toEqual([
      "fiber|net",
    ]);
  });
});
