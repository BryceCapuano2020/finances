import { describe, expect, it } from "vitest";
import { billMarks, withEntries } from "../budget/bill-marks.ts";
import { ledger } from "../budget/fixtures.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { entry, row } from "../testkit/schedule.ts";
import { billView } from "./bill.ts";
import { billsCardFigures } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planRowView } from "./plan.ts";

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

  it("shows what is owed while unpaid, and the exact plan for editing", () => {
    const view = billView(snapshot(), "2026-12", day(5), "net", { whole: false });
    expect(view).toMatchObject({ shownCents: 5550, editPlanCents: 6000, payee: "Fiber Co" });
  });

  it("lists recent payments newest first, with the stream keys to dismiss", () => {
    const view = billView(snapshot([older, paid]), "2026-12", day(15), "net", { whole: false });
    expect(view?.payments.map((p) => [p.id, p.shownCents])).toEqual([
      ["p1", 5550],
      ["p0", 5550],
    ]);
    expect(view?.streamIds).toEqual(["fiber|net"]);
  });

  it("lists six payments of a yearly bill, however far back they are", () => {
    const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];
    const yearly = entry({
      amountCents: -12000,
      anchor: "2026-03-05",
      categoryId: "net",
      cadence: { every: "month", interval: 12, day: 5 },
    });
    const charges = years.map((y) =>
      row(`${y}-03-05`, -12000, "Northwind", { id: `y${y}`, categoryId: "net" }),
    );
    const view = billView(
      { ...snapshot(), recurring: [], schedule: [yearly], transactions: charges },
      "2026-03",
      day(15),
      "net",
    );
    expect(view?.payments.map((p) => p.id)).toEqual(
      years
        .reverse()
        .slice(0, 6)
        .map((y) => `y${y}`),
    );
  });

  it("lists the oldest payment when it was paid after its due date", () => {
    const monthly = entry({
      amountCents: -12000,
      anchor: "2026-02-28",
      categoryId: "net",
      cadence: { every: "month", interval: 1, day: 28 },
    });
    const charges = ["2026-01-02", "2026-02-01", "2026-03-01"].map((d, i) =>
      row(d, -12000, "Northwind", { id: `p${i}`, categoryId: "net" }),
    );
    const view = billView(
      { ...snapshot(), recurring: [], schedule: [monthly], transactions: charges },
      "2026-03",
      day(15),
      "net",
    );
    expect(view?.payments.map((p) => p.id)).toEqual(["p2", "p1", "p0"]);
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
    expect(billsCardFigures(section([150000, 100000]), view)).toEqual({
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
    const figures = billsCardFigures(section([plannedCents, spentCents]), view);
    expect(figures.paidCents).toBeLessThanOrEqual(figures.totalCents);
    expect(figures).toEqual({ paidCents: paid, totalCents: plannedCents + 9000 });
  });

  it("counts overspend per category, so an unpaid bill still shows as left", () => {
    const view = billsView(marked(), "2026-12", day(15), { whole: false });
    const fixed = section([100000, 120000], [10000, 0]);
    expect(billsCardFigures(fixed, view)).toEqual({
      paidCents: 100000,
      totalCents: 119000,
    });
  });

  it("leaves out a weak suggestion", () => {
    const found = marked([], [pass]);
    const weak = found.schedule?.map((e) => ({
      ...e,
      state: "suggested" as const,
      strength: "weak" as const,
    }));
    expect(billsView({ ...found, schedule: weak ?? [] }, "2026-12", day(15)).rows).toEqual([]);
  });

  it("opens the marked bill by its stream key", () => {
    const view = billView(marked(), "2026-12", day(15), "metro|transit", { whole: false });
    expect(view).toMatchObject({ name: "Metro Pass", payee: "Metro Pass", marked: true });
    expect(view?.streamIds).toEqual(["metro|transit"]);
  });
});

const section = (...lines: [planCents: number, spentCents: number][]) => ({
  unlisted: { plannedCents: 9000, spentCents: 0 },
  rows: lines.map(([planCents, spentCents], i) =>
    planRowView({
      id: `c${i}`,
      name: `c${i}`,
      planCents,
      rolloverCents: 0,
      spentCents,
      whole: false,
    }),
  ),
});

describe("billMarks", () => {
  const charge = tx({
    id: "c",
    date: day(3),
    amountCents: -2000,
    merchant: "Metro",
    categoryId: "rent",
  });

  it("adds a charge as a monthly bill, and dismisses it again", () => {
    const [added] = billMarks([], { charge }, true);
    expect(added).toMatchObject({
      name: "Metro",
      amountCents: -2000,
      anchor: day(3),
      state: "confirmed",
      cadence: { every: "month", interval: 1, day: 3 },
    });
    const kept = withEntries({ schedule: [] }, [added as NonNullable<typeof added>]).schedule ?? [];
    expect(billMarks(kept, { charge }, false)).toEqual([{ ...added, state: "dismissed" }]);
    expect(billMarks([], { charge }, false)).toEqual([]);
  });

  it("dismisses a category's bills by its id and brings them back", () => {
    const entries = snapshot().schedule ?? [];
    const id = entries[0]?.categoryId ?? "";
    const gone = billMarks(entries, { billId: id }, false);
    expect(gone.map((e) => e.state)).toEqual(gone.map(() => "dismissed"));
    const back = billMarks(
      withEntries({ schedule: entries }, gone).schedule ?? [],
      { billId: id },
      true,
    );
    expect(back.map((e) => e.state)).toEqual(gone.map(() => "confirmed"));
  });
});
