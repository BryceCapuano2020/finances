import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { billAmountEdit } from "../budget/bill-edit.ts";
import type { Snapshot } from "../domain.ts";
import { settle } from "../schedule/index.ts";
import { CATEGORIES, household, MONTH, money, TODAY } from "../testkit/plan-household.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billCard } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { type CellEdit, storedFor } from "./cell-edit.ts";
import { cellLabels } from "./cell-labels.ts";
import { planView } from "./plan.ts";

interface Cell {
  key: string;
  label: string;
  amountCents: number;
  paid: boolean;
  edit: CellEdit | null;
}

const cellsOf = (snapshot: Snapshot, whole: boolean): Cell[] => {
  const { sections } = planView(snapshot, MONTH, { whole, today: TODAY, showUnused: false });
  const view = billsView(snapshot, MONTH, TODAY, { whole });
  const card = billCard(
    sections.find((s) => s.key === "fixed"),
    view,
  );
  return [
    ...card.rows.map((r) => ({
      key: r.key,
      label: r.label,
      amountCents: r.amountCents,
      paid: r.kind === "bill" && r.bill?.paid === true,
      edit: r.edit,
    })),
    ...sections
      .filter((s) => s.key !== "fixed")
      .flatMap((s) => s.rows)
      .map((r) => ({
        key: `section/${r.id}`,
        label: r.label ?? r.name,
        amountCents: r.planCents,
        paid: false,
        edit: r.edit ?? null,
      })),
  ];
};

const saved = (snapshot: Snapshot, edit: CellEdit, stored: number): Snapshot => {
  if (edit.kind === "bill") {
    const moved = billAmountEdit(snapshot, edit.entryId, stored, MONTH, TODAY);
    if (!moved) return snapshot;
    const lines = new Map(moved.lines.map((l) => [`${l.month}/${l.categoryId}`, l]));
    return {
      ...snapshot,
      schedule: (snapshot.schedule ?? []).map((e) => (e.id === edit.entryId ? moved.entry : e)),
      budget: snapshot.budget.map((l) => lines.get(`${l.month}/${l.categoryId}`) ?? l),
    };
  }
  const line = snapshot.budget.find((l) => l.categoryId === edit.categoryId);
  return {
    ...snapshot,
    budget: [
      ...snapshot.budget.filter((l) => l !== line),
      {
        month: MONTH,
        categoryId: edit.categoryId,
        rolloverCents: line?.rolloverCents ?? 0,
        plannedCents: stored,
      },
    ],
  };
};

const settledBy = (snapshot: Snapshot) =>
  JSON.stringify(
    settle(snapshot.schedule ?? [], snapshot.transactions, "2030-01-01", TODAY, TODAY).map((d) => [
      d.entryId,
      d.payments.map((p) => p.transactionId),
    ]),
  );

const typedInto = (snapshot: Snapshot, key: string, typed: number, whole: boolean) => {
  const edit = cellsOf(snapshot, whole).find((c) => c.label === key)?.edit;
  const stored = edit ? storedFor(edit, typed) : null;
  const after = edit && stored !== null ? saved(snapshot, edit, stored) : null;
  return after && settledBy(after) === settledBy(snapshot) ? after : null;
};

const movedBeside = (snapshot: Snapshot, edit: CellEdit | null, label: string) => {
  if (edit?.kind !== "bill") return [];
  const category = snapshot.schedule?.find((e) => e.id === edit.entryId)?.categoryId ?? "";
  return [`${label} beyond bills`, category, `${category} beyond bills`];
};

const choice = fc.nat({ max: 50 });
const dollars = money(1, 3_000).map((d) => d * 100);

describe("typing an amount into the Budget", () => {
  it.each([false, true])("shows the number typed (whole %s)", (whole) => {
    fc.assert(
      fc.property(household, choice, dollars, (snapshot, pick, typed) => {
        const editable = cellsOf(snapshot, whole).filter((c) => c.edit);
        const cell = editable[pick % Math.max(1, editable.length)];
        const after = cell ? typedInto(snapshot, cell.label, typed, whole) : null;
        fc.pre(cell !== undefined && after !== null);
        const shown = cellsOf(after as Snapshot, whole).find((c) => c.label === cell?.label);
        expect(shown?.amountCents ?? 0).toBe(typed);
      }),
      { numRuns: 2_000 },
    );
  });

  it("changes no other row, except the rest row beside an edited bill", () => {
    fc.assert(
      fc.property(household, choice, dollars, (snapshot, pick, typed) => {
        const before = cellsOf(snapshot, false);
        const editable = before.filter((c) => c.edit);
        const cell = editable[pick % Math.max(1, editable.length)];
        const after = cell ? typedInto(snapshot, cell.label, typed, false) : null;
        fc.pre(cell !== undefined && after !== null);
        const moved = movedBeside(snapshot, cell?.edit ?? null, cell?.label ?? "");
        const others = (cells: Cell[]) =>
          Object.fromEntries(
            cells
              .filter(
                (c) => c.label !== cell?.label && !moved.includes(c.label) && c.amountCents !== 0,
              )
              .map((c) => [c.label, c.amountCents]),
          );
        expect(others(cellsOf(after as Snapshot, false))).toEqual(others(before));
      }),
      { numRuns: 2_000 },
    );
  });

  it("never changes what a paid bill's row shows", () => {
    fc.assert(
      fc.property(household, choice, fc.oneof(fc.constant(0), dollars), (snapshot, pick, typed) => {
        const before = cellsOf(snapshot, false);
        const editable = before.filter((c) => c.edit);
        const cell = editable[pick % Math.max(1, editable.length)];
        const after = cell ? typedInto(snapshot, cell.label, typed, false) : null;
        fc.pre(cell !== undefined && after !== null);
        const paid = before.filter((c) => c.paid);
        const now = cellsOf(after as Snapshot, false);
        expect(paid.map((c) => now.find((n) => n.key === c.key))).toEqual(paid);
      }),
      { numRuns: 2_000 },
    );
  });

  const water = entry({
    name: "Water Co",
    amountCents: -8_800,
    anchor: "2030-03-20",
    categoryId: "fixedA",
    cadence: monthly(20),
  });
  const home = (paidCents: number, plannedCents: number): Snapshot => ({
    asOf: TODAY,
    accounts: [],
    categories: CATEGORIES,
    transactions: paidCents
      ? [row("2030-03-20", -paidCents, "Water Co", { categoryId: "fixedA" })]
      : [],
    budget: [{ month: MONTH, categoryId: "fixedA", plannedCents, rolloverCents: 0 }],
    recurring: [],
    schedule: [water],
    rules: [],
    holdings: [],
  });
  const figures = (snapshot: Snapshot) =>
    cellsOf(snapshot, false).map((c) => [c.key.split("/").at(-1), c.amountCents, c.edit?.kind]);

  it("leaves the plan equal to the bills when the rest row is cleared", () => {
    const after = typedInto(home(8_800, 10_000), "fixedA beyond bills", 0, false) as Snapshot;
    expect(after.budget[0]?.plannedCents).toBe(8_800);
    expect(figures(after)).toEqual([[expect.anything(), 8_800, undefined]]);
  });

  it("keeps the rest row as text while it holds money saved on a bill", () => {
    expect(figures(home(7_000, 10_000))).toEqual([
      [expect.anything(), 7_000, undefined],
      ["rest", 3_000, undefined],
    ]);
  });

  it("refuses a bill that costs nothing", () => {
    const [bill] = cellsOf(home(0, 8_800), false);
    expect(bill?.edit?.kind).toBe("bill");
    expect(storedFor(bill?.edit as CellEdit, 0)).toBeNull();
  });

  it("edits an unpaid bill outside Fixed, unless its category holds a second one", () => {
    const insured = (names: string[]) => ({
      ...home(0, 0),
      budget: [],
      schedule: names.map((name) => ({ ...water, id: name, name, categoryId: "yearly" })),
    });
    const edits = (names: string[]) =>
      cellsOf(insured(names), false)
        .filter((c) => !c.key.startsWith("section/"))
        .map((c) => c.edit?.kind ?? null);
    expect(edits(["Shield"])).toEqual(["bill"]);
    expect(edits(["Shield", "Sentinel"])).toEqual([null, null]);
  });

  it("names every cell apart, whatever the categories are called", () => {
    const twins = [...CATEGORIES, ...CATEGORIES].map((c, i) => ({
      ...c,
      id: `c${i}`,
      name: "Insurance",
    }));
    const labels = [...cellLabels(twins).values()];
    expect(new Set(labels).size).toBe(twins.length);
    expect(cellLabels(CATEGORIES).get("fixedA")).toBe("fixedA");
  });

  const yearly = (paidCents: number) => ({
    ...home(0, 0),
    transactions: [row("2030-03-20", -paidCents, "Water Co", { categoryId: "yearly" })],
    budget: [{ month: MONTH, categoryId: "yearly", plannedCents: 30_000, rolloverCents: 0 }],
    schedule: [{ ...water, amountCents: -10_000, categoryId: "yearly" }],
  });

  it("takes a bill paid over outside Fixed out of its section while there is room", () => {
    const { sections, top } = planView(yearly(12_000), MONTH, { whole: false, today: TODAY });
    const rowOf = sections.flatMap((s) => s.rows).find((r) => r.id === "yearly");
    expect([rowOf?.planCents, rowOf?.overCents, top.plannedCents]).toEqual([18_000, 0, 30_000]);
  });

  it("leaves a paid bill's amount as text, and a weekly bill's too", () => {
    const [paid] = cellsOf(home(8_800, 8_800), false);
    expect(paid?.edit).toBeNull();
    const weekly = { ...water, cadence: { every: "week", interval: 1 } as const };
    const [several] = cellsOf({ ...home(0, 0), schedule: [weekly] }, false);
    expect(several?.edit).toBeNull();
  });
});
