import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billsView } from "./bills.ts";
import { planRowView, planView, planViews } from "./plan.ts";

const d = (dollars: number) => dollars * 100;
const cats = (...ids: string[]) =>
  ids.map((id) => category({ id, variability: "flexible", rollover: true }));

const plan = (
  rows: Array<[string, number, number, number]>,
  extra = [] as ReturnType<typeof tx>[],
  month = "2026-12",
) =>
  planView(
    ledger({
      asOf: "2026-12-15",
      categories: cats(...rows.map(([id]) => id)),
      budget: rows.map(([categoryId, p, r]) =>
        line({ categoryId, plannedCents: d(p), rolloverCents: d(r), month }),
      ),
      transactions: [
        ...rows.map(([id, , , s]) => spend(`t-${id}`, "2026-12-03", d(s), id)),
        ...extra,
      ],
    }),
    month,
  );

describe("plan rollover rows", () => {
  it.each([
    [450, 40, 161, 329, 0],
    [200, -263, 445, 0, 508],
    [300, 1938, 0, 2238, 0],
    [0, 0, 25, 0, 25],
  ])("plan %i rollover %i spent %i leaves %i, over %i", (p, r, s, left, over) => {
    const row = planRowView({
      id: "a",
      name: "a",
      planCents: d(p),
      rolloverCents: d(r),
      spentCents: d(s),
    });
    expect(row).toMatchObject({
      planCents: d(p),
      rolloverCents: d(r),
      spentCents: d(s),
      leftCents: d(left),
      overCents: d(over),
    });
  });

  it("shows an unplanned row as over, with no left", () => {
    const view = planView(
      ledger({
        asOf: "2026-12-15",
        categories: cats("a"),
        budget: [line({ categoryId: "a", plannedCents: d(10) })],
        transactions: [spend("x", "2026-12-02", d(25), "a"), spend("y", "2026-12-02", d(5), "a")],
      }),
      "2026-12",
    );
    expect(view.sections[0]?.rows[0]).toMatchObject({ leftCents: 0, overCents: d(20) });
    const unplanned = plan([["b", 0, 0, 25]]).sections[0]?.rows[0];
    expect(unplanned).toMatchObject({ leftCents: 0, overCents: d(25), unplanned: true });
  });
});

describe("plan rows from a month", () => {
  it("carries a negative rollover whole", () => {
    const row = plan([["a", 200, -263, 445]]).sections[0]?.rows[0];
    expect(row).toMatchObject({ rolloverCents: d(-263), leftCents: 0, overCents: d(508) });
  });

  it("reads rollover from the budget line", () => {
    const row = plan([["a", 450, 40, 161]]).sections[0]?.rows[0];
    expect(row).toMatchObject({ rolloverCents: d(40), leftCents: d(329) });
  });
});

describe("plan totals", () => {
  const rows: Array<[string, number, number, number]> = [
    ["a", 450, 40, 161],
    ["b", 580, 0, 210],
    ["c", 15, 0, 22],
  ];

  it("heads a section with the sum of its planned amounts", () => {
    const section = plan(rows).sections[0];
    expect(section).toMatchObject({ plannedCents: d(1045), spentCents: d(393) });
  });

  it("sums the top figures from the sections", () => {
    const view = plan(rows);
    expect(view.top).toEqual({
      plannedCents: d(1045),
      spentCents: d(393),
      leftCents: d(652),
    });
  });

  it("rounds a section total from exact cents once", () => {
    const view = planView(
      ledger({
        asOf: "2026-12-15",
        categories: cats("a", "b", "c"),
        budget: ["a", "b", "c"].map((id) => line({ categoryId: id, plannedCents: 10000 })),
        transactions: [
          spend("1", "2026-12-02", 250, "a"),
          spend("2", "2026-12-02", 149, "b"),
          spend("3", "2026-12-02", 150, "c"),
        ],
      }),
      "2026-12",
    );
    const section = view.sections[0];
    expect(section?.rows.map((r) => r.spentCents)).toEqual([300, 100, 100]);
    expect(section?.spentCents).toBe(500);
    expect(view.top.spentCents).toBe(500);
    expect(view.top.leftCents).toBe(29500);
  });

  it("nets uncategorized money in against uncategorized spending", () => {
    const view = plan(
      [["a", 100, 0, 0]],
      [
        tx({ id: "u1", amountCents: -148, categoryId: null, date: "2026-12-04" }),
        tx({ id: "u2", amountCents: 20, categoryId: null, date: "2026-12-05" }),
        tx({ id: "u3", amountCents: 30, categoryId: null, date: "2026-12-06" }),
      ],
    );
    const row = view.sections.flatMap((s) => s.rows).find((r) => r.id === "uncategorized");
    expect(row?.spentCents).toBe(100);
  });
});

describe("unplanned section", () => {
  const view = planView(
    ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "a", variability: "flexible" }),
        category({ id: "b", variability: "flexible" }),
        category({ id: "c", variability: "non_monthly" }),
      ],
      budget: [line({ categoryId: "a", plannedCents: 10000 })],
      transactions: [
        spend("1", "2026-12-02", 4000, "a"),
        spend("2", "2026-12-02", 2500, "b"),
        spend("3", "2026-12-02", 1500, "c"),
        tx({ id: "u", amountCents: -999, categoryId: null, date: "2026-12-03" }),
      ],
    }),
    "2026-12",
  );

  it("holds spent rows with no plan from flexible and non monthly", () => {
    const unplanned = view.sections.find((s) => s.key === "unplanned");
    expect(unplanned?.rows.map((r) => r.id).sort()).toEqual(["b", "c", "uncategorized"]);
    expect(view.sections.find((s) => s.key === "flexible")?.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("heads each section with its own rows and the top with all sections", () => {
    for (const s of view.sections) {
      const exact = { unplanned: 2500 + 1500 + 999, flexible: 4000 }[s.key as string];
      expect(s.spentCents).toBe(Math.round((exact ?? 0) / 100) * 100);
    }
    expect(view.top.spentCents).toBe(Math.round((4000 + 2500 + 1500 + 999) / 100) * 100);
  });
});

describe("Fixed section is the bills shown plus stream-less fixed rows", () => {
  const rent = category({ id: "rent", variability: "fixed" });
  const gym = category({ id: "gym", variability: "fixed" });
  const base = (transactions: ReturnType<typeof tx>[]) =>
    ledger({
      asOf: "2026-12-15",
      categories: [rent, gym, ...cats("a")],
      budget: [
        line({ categoryId: "rent", plannedCents: d(1500) }),
        line({ categoryId: "a", plannedCents: d(100) }),
      ],
      recurring: [
        stream({
          id: "s",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -d(1500),
          lastDate: "2026-11-01",
          nextDate: "2026-12-01",
        }),
      ],
      transactions,
    });
  const rentPaid = (id: string, date: string) =>
    tx({ id, categoryId: "rent", merchant: "Landlord", amountCents: -d(1500), date });

  it("counts both charges of a bill paid twice, so the top is the real spending", () => {
    const view = planView(
      base([rentPaid("r1", "2026-12-01"), rentPaid("r2", "2026-12-02")]),
      "2026-12",
    );
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(fixed).toMatchObject({ plannedCents: d(1500), spentCents: d(3000) });
    expect(view.top.spentCents).toBe(d(3000));
  });

  it("shows a bill's plan and an unpaid bill as spent zero", () => {
    const fixed = planView(base([]), "2026-12").sections.find((s) => s.key === "fixed");
    expect(fixed?.rows[0]).toMatchObject({ id: "rent", planCents: d(1500), spentCents: 0 });
  });

  it("moves a fixed category with spending, no plan and no bill to Unplanned", () => {
    const view = planView(
      base([tx({ id: "g", categoryId: "gym", amountCents: -d(40), date: "2026-12-03" })]),
      "2026-12",
    );
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(fixed?.rows.map((r) => r.id)).not.toContain("gym");
    const unplanned = view.sections.find((s) => s.key === "unplanned");
    expect(unplanned?.rows.map((r) => r.id)).toContain("gym");
  });
});

describe("round 5 rules", () => {
  it("puts every flexible row with no plan in Unplanned, spent or not", () => {
    const view = planView(
      ledger({
        asOf: "2026-12-15",
        categories: [
          category({ id: "a", variability: "flexible" }),
          category({ id: "z", variability: "flexible" }),
        ],
        budget: [line({ categoryId: "a", plannedCents: 10000 })],
        transactions: [spend("1", "2026-12-02", 4000, "a")],
      }),
      "2026-12",
    );
    expect(view.sections.find((s) => s.key === "unplanned")?.rows.map((r) => r.id)).toEqual(["z"]);
    expect(view.sections.find((s) => s.key === "flexible")?.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("plans a paid bill at its paid amount and an unpaid bill at its plan", () => {
    const rent = category({ id: "rent", variability: "fixed" });
    const ins = category({ id: "ins", variability: "fixed" });
    const snapshot = ledger({
      asOf: "2026-12-15",
      categories: [rent, ins],
      budget: [
        line({ categoryId: "rent", plannedCents: d(1500) }),
        line({ categoryId: "ins", plannedCents: d(450) }),
      ],
      recurring: [
        stream({
          id: "s1",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -d(1500),
          lastDate: "2026-11-01",
          nextDate: "2026-12-01",
        }),
        stream({
          id: "s2",
          categoryId: "ins",
          merchant: "Acme",
          amountCents: -d(450),
          lastDate: "2026-11-20",
          nextDate: "2026-12-20",
        }),
      ],
      transactions: [
        tx({
          id: "p",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -d(1400),
          date: "2026-12-01",
        }),
      ],
    });
    const view = planView(snapshot, "2026-12", { today: "2026-12-15" });
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(fixed?.rows.find((r) => r.id === "rent")).toMatchObject({
      planCents: d(1400),
      spentCents: d(1400),
    });
    expect(fixed?.rows.find((r) => r.id === "ins")).toMatchObject({
      planCents: d(450),
      spentCents: 0,
    });
    expect(fixed?.plannedCents).toBe(billsView(snapshot, "2026-12", "2026-12-15").totalCents);
  });
});

describe("Hidden row in plan mode", () => {
  it("keeps a hidden category's spending in Unplanned so the top does not change", () => {
    const make = (disabled: boolean) =>
      planView(
        ledger({
          asOf: "2026-12-15",
          categories: [
            category({ id: "a", variability: "flexible" }),
            category({ id: "h", variability: "flexible", disabled }),
          ],
          budget: [line({ categoryId: "a", plannedCents: 10000 })],
          transactions: [spend("1", "2026-12-02", 4000, "a"), spend("2", "2026-12-02", 2500, "h")],
        }),
        "2026-12",
      );
    const hidden = make(true);
    expect(hidden.top.spentCents).toBe(make(false).top.spentCents);
    const row = hidden.sections
      .find((s) => s.key === "unplanned")
      ?.rows.find((r) => r.id === "hidden");
    expect(row).toMatchObject({ hidden: true, spentCents: 2500 });
  });
});

describe("hidden fixed and non-monthly categories", () => {
  const make = (disabled: boolean) =>
    planView(
      ledger({
        asOf: "2026-12-15",
        categories: [
          category({ id: "rent", variability: "fixed" }),
          category({ id: "gym", variability: "fixed", disabled }),
          category({ id: "ins", variability: "non_monthly", disabled }),
        ],
        recurring: [
          stream({
            id: "s1",
            categoryId: "gym",
            merchant: "Gym Co",
            amountCents: -d(30),
            lastDate: "2026-11-05",
            nextDate: "2026-12-05",
          }),
        ],
        transactions: [
          spend("1", "2026-12-05", d(30), "gym"),
          spend("2", "2026-12-06", d(80), "ins"),
          spend("3", "2026-12-02", d(100), "rent"),
        ],
      }),
      "2026-12",
      { today: "2026-12-15" },
    );

  it("keeps the budget top the same when they are hidden", () => {
    expect(make(true).top.spentCents).toBe(make(false).top.spentCents);
  });

  it("keeps a hidden bill in the fixed section", () => {
    const fixed = (v: ReturnType<typeof make>) => v.sections.find((s) => s.key === "fixed");
    expect(fixed(make(true))?.spentCents).toBe(fixed(make(false))?.spentCents);
    expect(fixed(make(true))?.plannedCents).toBe(fixed(make(false))?.plannedCents);
  });
});

describe("idle non-monthly rows", () => {
  const view = planView(
    ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "idle", variability: "non_monthly" }),
        category({ id: "paid", variability: "non_monthly" }),
      ],
      transactions: [spend("1", "2026-12-02", 4000, "paid")],
    }),
    "2026-12",
  );
  const rows = (key: string) => view.sections.find((s) => s.key === key)?.rows.map((r) => r.id);

  it("keeps a row with no plan and no spend out of Unplanned", () => {
    expect(rows("unplanned")).toEqual(["paid"]);
    expect(rows("non_monthly")).toEqual(["idle"]);
  });
});

describe("planViews", () => {
  const month = "2026-12";
  const base = ledger({
    asOf: "2026-12-15",
    categories: [
      ...cats("a", "b"),
      category({ id: "yearly", variability: "non_monthly" }),
      category({ id: "rent", variability: "fixed" }),
    ],
    budget: [line({ categoryId: "a", plannedCents: d(100), month })],
    transactions: [spend("t-a", "2026-12-03", d(40), "a"), spend("t-b", "2026-12-04", d(5), "b")],
  });
  const options = { averages: true, today: "2026-12-15", keep: new Set(["b"]) } as const;
  const scans = (run: (counted: typeof base) => unknown) => {
    let reads = 0;
    const counted = {
      ...base,
      get transactions() {
        reads++;
        return base.transactions;
      },
    };
    run(counted);
    return reads;
  };

  it.each([false, true])("matches two separate planView calls (showUnused %s)", (showUnused) => {
    const pair = planViews(base, month, { ...options, showUnused });
    expect(pair.shown).toEqual(planView(base, month, { ...options, showUnused }));
    expect(pair.everything).toEqual(planView(base, month, { ...options, showUnused: true }));
  });

  it("reads the ledger no more often than one planView call", () => {
    const one = scans((s) => planView(s, month, { ...options, showUnused: false }));
    expect(one).toBeGreaterThan(0);
    expect(scans((s) => planViews(s, month, { ...options, showUnused: false }))).toBe(one);
  });
});

describe("the Flexible header", () => {
  it("is the sum of planned amounts while each row keeps its own rollover", () => {
    const view = plan([
      ["food", 500, -700, 0],
      ["shopping", 300, 0, 0],
    ]);
    const flexible = view.sections.find((s) => s.key === "flexible");
    expect(flexible?.plannedCents).toBe(d(800));
    expect(flexible?.rows.map((r) => r.rolloverCents)).toEqual([d(-700), 0]);
  });
});
