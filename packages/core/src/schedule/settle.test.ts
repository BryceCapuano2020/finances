import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { type ScheduleEntry, settle } from "./index.ts";
import { entry, monthly, row, rows } from "./testkit.ts";

const rent = entry({ name: "Elm Court", amountCents: -100_000, anchor: "2026-10-01" });
const job = entry({
  name: "Acme",
  amountCents: 200_000,
  anchor: "2026-12-04",
  cadence: { every: "week", interval: 2 },
});

const december = (entries: ScheduleEntry[], history: Transaction[], today = "2026-12-21") =>
  settle(entries, history, "2026-12-01", "2026-12-31", today);

const statuses = (entries: ScheduleEntry[], history: Transaction[], today?: string) =>
  december(entries, history, today).map((d) => d.status);

describe("matching", () => {
  it("takes only payments with the entry's sign", () => {
    expect(statuses([rent], [row("2026-12-01", 100_000, "Elm Court")])).toEqual(["late"]);
  });

  it("matches a category only when the entry is alone in it", () => {
    const bill = { ...rent, categoryId: "rent" };
    const paid = [row("2026-12-01", -100_000, "Check 12", { categoryId: "rent" })];
    expect(statuses([bill], paid)).toEqual(["paid"]);
    const other = entry({
      name: "Storage",
      amountCents: -100_000,
      categoryId: "rent",
      anchor: "2026-12-01",
    });
    expect(statuses([bill, other], paid)).toEqual(["late", "late"]);
  });

  it("never gives one entry a payment that names another", () => {
    const bill = { ...rent, categoryId: "home" };
    const other = entry({ name: "Storage", amountCents: -5000, anchor: "2026-12-01" });
    const paid = [row("2026-12-01", -100_000, "Storage", { categoryId: "home" })];
    expect(december([bill, other], paid).find((d) => d.entryId === rent.id)?.status).toBe("late");
  });

  it("never pays two months with one payment", () => {
    const dues = settle(
      [rent],
      [row("2026-11-30", -100_000, "Elm Court")],
      "2026-11-01",
      "2027-01-31",
      "2026-12-21",
    );
    expect(dues.map((d) => [d.dueOn, d.status])).toEqual([
      ["2026-12-01", "paid"],
      ["2027-01-01", "due"],
    ]);
  });

  it("pays the earlier date when a payment is exactly between two", () => {
    const bill = { ...rent, cadence: monthly(1), anchor: "2026-11-01" };
    const dues = settle(
      [bill],
      [row("2026-11-16", -100_000, "Elm Court")],
      "2026-11-01",
      "2026-12-31",
      "2026-12-21",
    );
    expect(dues.map((d) => d.status)).toEqual(["paid", "late"]);
  });

  it("splits a shared payee by amount first", () => {
    const small = entry({ id: "small", name: "Apple", amountCents: -1000, anchor: "2026-12-01" });
    const large = entry({
      id: "large",
      name: "Apple",
      amountCents: -1100,
      anchor: "2026-12-05",
      cadence: monthly(5),
    });
    const dues = december([small, large], [row("2026-12-05", -1000, "Apple")]);
    expect(dues.map((d) => [d.entryId, d.status])).toEqual([
      ["small", "paid"],
      ["large", "late"],
    ]);
  });

  it("ignores pending rows until they post", () => {
    expect(statuses([rent], [row("2026-12-01", -100_000, "Elm Court", { pending: true })])).toEqual(
      ["late"],
    );
  });
});

describe("amounts", () => {
  const paying = (cents: number, over: Partial<ScheduleEntry> = {}) =>
    december([{ ...rent, ...over }], [row("2026-12-01", -cents, "Elm Court")])[0];

  it("calls one half part-paid and two halves paid", () => {
    expect(paying(50_000)).toMatchObject({
      status: "part-paid",
      expectedCents: 100_000,
      paidCents: 50_000,
    });
    const halves = rows(["2026-12-01", "2026-12-15"], -50_000, "Elm Court");
    expect(statuses([rent], halves)).toEqual(["paid"]);
  });

  it("settles within 25 percent", () => {
    expect(paying(75_000)?.status).toBe("paid");
    expect(paying(74_999)?.status).toBe("part-paid");
  });

  it("settles a much larger bill when no other entry shares the payee", () => {
    expect(paying(200_000)).toMatchObject({ status: "paid", paidCents: 200_000 });
  });

  it("leaves a much larger amount alone when the payee is shared", () => {
    const twin = { ...rent, id: "twin", amountCents: -90_000 };
    expect(statuses([rent, twin], [row("2026-12-01", -200_000, "Elm Court")])).toEqual([
      "late",
      "late",
    ]);
  });

  it("accepts any amount when the amount varies", () => {
    expect(paying(12_000, { amountVaries: true })).toMatchObject({
      status: "paid",
      expectedCents: 12_000,
    });
  });
});

describe("paychecks", () => {
  const pays = (history: Transaction[], over: Partial<ScheduleEntry> = {}) =>
    december([{ ...job, ...over }], history).map((d) => [d.dueOn, d.status, d.paidCents]);

  it("is settled by its payer near the date at any amount, and by nothing further off", () => {
    const raised = [row("2026-12-04", 500_000, "Acme")];
    expect(pays(raised)[0]).toEqual(["2026-12-04", "paid", 500_000]);
    const early = [row("2026-11-27", 500_000, "Acme")];
    expect(pays(early)[0]).toEqual(["2026-12-04", "late", 0]);
  });

  it("is not moved by a regular-sized correction a week early", () => {
    const history = [row("2026-12-04", 200_000, "Acme"), row("2026-12-11", 200_000, "Acme")];
    const dues = december([job], history, "2026-12-12");
    expect(dues[1]).toMatchObject({ dueOn: "2026-12-18", status: "due", paidCents: 0 });
  });

  it("is one paycheck when several deposits land on the pay date", () => {
    const history = [row("2026-12-04", 190_000, "Acme"), row("2026-12-04", 900_000, "Acme")];
    expect(pays(history)[0]).toEqual(["2026-12-04", "paid", 1_090_000]);
  });
});

describe("weekends and bank holidays", () => {
  it("lets pay dated on one arrive 3 days early", () => {
    // Dec 25 2026 is a holiday, so the pay lands on the 24th, or as early as the 22nd.
    const christmas = { ...job, anchor: "2026-12-25" };
    const dues = december([christmas], [row("2026-12-22", 200_000, "Acme")], "2026-12-23");
    expect(dues.find((d) => d.dueOn === "2026-12-25")?.status).toBe("paid");
  });
});

describe("status", () => {
  it("is late the day after the due date, weekends included", () => {
    // Dec 5 2026 is a Saturday.
    const bill = { ...rent, cadence: monthly(5) };
    expect(statuses([bill], [], "2026-12-05")).toEqual(["due"]);
    expect(statuses([bill], [], "2026-12-06")).toEqual(["late"]);
  });

  it("turns paid when the late payment arrives", () => {
    expect(statuses([rent], [row("2026-12-12", -100_000, "Elm Court")])).toEqual(["paid"]);
  });
});

describe("which entries count", () => {
  const as = (over: Partial<ScheduleEntry>) => december([{ ...rent, ...over }], []).length;

  it("counts confirmed and strong suggestions, not weak or dismissed ones", () => {
    expect(as({ state: "confirmed" })).toBe(1);
    expect(as({ state: "suggested", strength: "strong" })).toBe(1);
    expect(as({ state: "suggested", strength: "weak" })).toBe(0);
    expect(as({ state: "dismissed" })).toBe(0);
  });

  it("stops at the entry's end", () => {
    expect(as({ endsOn: "2026-11-30" })).toBe(0);
  });

  it("owes nothing before the anchor but keeps what was paid", () => {
    const bill = { ...rent, anchor: "2027-01-01" };
    expect(december([bill], [])).toEqual([]);
    expect(statuses([bill], [row("2026-12-01", -100_000, "Elm Court")])).toEqual(["paid"]);
  });

  it("answers the same whatever range is asked for", () => {
    const history = rows(["2026-10-30", "2026-12-01"], -100_000, "Elm Court");
    const wide = settle([rent], history, "2026-10-01", "2027-02-28", "2026-12-21");
    expect(december([rent], history)).toEqual(wide.filter((d) => d.dueOn.startsWith("2026-12")));
  });
});
