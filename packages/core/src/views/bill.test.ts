import { describe, expect, it } from "vitest";
import { ledger } from "../budget/fixtures.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billView } from "./bill.ts";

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
