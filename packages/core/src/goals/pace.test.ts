import { describe, expect, it } from "vitest";
import type { ChangeBatch } from "../changes/types.ts";
import { WHOLE_RECORD } from "../changes/types.ts";
import type { Goal } from "../domain.ts";
import { accountSavedSeries, changeSavedSeries, goalPace } from "./pace.ts";

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: "g",
  name: "Trip",
  targetCents: 120_000,
  currentCents: 0,
  monthlyPlannedCents: 10_000,
  targetMonth: "2031-06",
  ...over,
});

const undated = (over: Partial<Goal> = {}): Goal => {
  const { targetMonth, ...rest } = goal(over);
  return rest;
};

const history = [
  { date: "2030-06-15", cents: 0 },
  { date: "2030-09-15", cents: 40_000 },
];

describe("goalPace", () => {
  it("is behind when saved trails the planned monthly pace", () => {
    const pace = goalPace(goal(), history, 50_000, "2030-12-15");
    expect(pace.status).toBe("behind");
    expect(pace.saved.at(-1)).toEqual({ date: "2030-12-15", cents: 50_000 });
    expect(pace.pace[0]).toEqual({ date: "2030-06-15", cents: 0 });
    expect(pace.gapCents).toBeGreaterThan(-11_000);
    expect(pace.gapCents).toBeLessThan(-9_000);
  });

  it("is ahead when saved meets or beats the pace", () => {
    expect(goalPace(goal(), history, 80_000, "2030-12-15").status).toBe("ahead");
  });

  it("runs the pace line out to the target on the planned rate", () => {
    const pace = goalPace(goal(), history, 50_000, "2030-12-15");
    expect(pace.pace.at(-1)).toEqual({ date: "2031-06-15", cents: 120_000 });
  });

  it("caps the expected amount at the target", () => {
    const pace = goalPace(goal({ targetCents: 30_000 }), history, 40_000, "2030-12-15");
    expect(pace.status).toBe("ahead");
    expect(pace.gapCents).toBe(10_000);
  });

  it("derives the rate from the target month when there is no monthly plan", () => {
    const pace = goalPace(
      goal({ monthlyPlannedCents: 0, targetMonth: "2031-06" }),
      history,
      10_000,
      "2030-12-15",
    );
    expect(pace.pace.length).toBe(2);
    expect(pace.status).toBe("behind");
    expect(pace.projected).not.toBeNull();
  });

  it("has no status, gap or pace line without a target month, but still projects", () => {
    const pace = goalPace(undated(), history, 50_000, "2030-12-15");
    expect(pace).toMatchObject({ pace: [], status: null, gapCents: null, late: false });
    expect(pace.projectedMonth).toBe("2031-07");
  });

  it("has no pace, status or projection without a plan or a target month", () => {
    const pace = goalPace(undated({ monthlyPlannedCents: 0 }), history, 10_000, "2030-12-15");
    expect(pace).toMatchObject({
      pace: [],
      status: null,
      gapCents: null,
      projected: null,
      projectedMonth: null,
      late: false,
    });
  });

  it("projects the finish from the saved amount at the same rate as the pace", () => {
    const pace = goalPace(goal(), history, 50_000, "2030-12-15");
    expect(pace.projected?.cents).toBe(120_000);
    expect(pace.projectedMonth).toBe("2031-07");
    expect(pace.projected?.date).toBe("2031-07-15");
  });

  it("projects from a single point when a monthly plan exists", () => {
    const pace = goalPace(goal(), [], 20_000, "2030-12-15");
    expect(pace.pace).toEqual([]);
    expect(pace.projectedMonth).toBe("2031-10");
  });

  it("flags a projection past the target month as late", () => {
    const pace = goalPace(goal({ targetMonth: "2031-03" }), history, 50_000, "2030-12-15");
    expect(pace.late).toBe(true);
    expect(goalPace(goal({ targetMonth: "2031-12" }), history, 50_000, "2030-12-15").late).toBe(
      false,
    );
  });

  it("has no projection past a hundred years", () => {
    const slow = goal({ monthlyPlannedCents: 1 });
    expect(goalPace(slow, history, 50_000, "2030-12-15").projected).toBeNull();
  });

  it("has no projection once the target is reached", () => {
    expect(goalPace(goal(), history, 130_000, "2030-12-15").projected).toBeNull();
  });

  it("works with no history", () => {
    const pace = goalPace(goal(), [], 10_000, "2030-12-15");
    expect(pace.saved).toEqual([{ date: "2030-12-15", cents: 10_000 }]);
    expect(pace.status).toBeNull();
  });
});

describe("accountSavedSeries", () => {
  const rows = [
    { accountId: "a", date: "2030-10-30", balanceCents: 100 },
    { accountId: "b", date: "2030-10-30", balanceCents: 50 },
    { accountId: "a", date: "2030-10-31", balanceCents: 120 },
    { accountId: "b", date: "2030-10-31", balanceCents: 60 },
    { accountId: "a", date: "2030-11-15", balanceCents: 200 },
    { accountId: "b", date: "2030-11-15", balanceCents: 70 },
    { accountId: "c", date: "2030-11-15", balanceCents: 999 },
  ];

  it("sums the linked accounts and keeps the last day of each month", () => {
    expect(accountSavedSeries(rows, ["a", "b"])).toEqual([
      { date: "2030-10-31", cents: 180 },
      { date: "2030-11-15", cents: 270 },
    ]);
  });
});

describe("changeSavedSeries", () => {
  const batch = (
    id: string,
    at: string,
    rows: ChangeBatch["rows"],
    over: Partial<ChangeBatch> = {},
  ): ChangeBatch => ({ id, at, actor: { kind: "user" }, rows, ...over });
  const saved = (after: number, entityId = "g") => ({
    entity: "goal" as const,
    entityId,
    field: "current_cents",
    before: 0,
    after,
  });

  it("reads saved amounts from the goal's own edits in date order, skipping undone batches", () => {
    const batches = [
      batch("3", "2030-11-02T10:00:00Z", [saved(300)]),
      batch("2", "2030-10-02T10:00:00Z", [saved(200)], { undoneBy: "x" }),
      batch("1", "2030-09-02T10:00:00Z", [saved(100)]),
      batch("4", "2030-11-03T10:00:00Z", [saved(5, "other")]),
      batch("0", "2030-08-02T10:00:00Z", [
        {
          entity: "goal",
          entityId: "g",
          field: WHOLE_RECORD,
          before: null,
          after: { current_cents: 50 },
        },
      ]),
    ];
    expect(changeSavedSeries(batches, "g")).toEqual([
      { date: "2030-08-02", cents: 50 },
      { date: "2030-09-02", cents: 100 },
      { date: "2030-11-02", cents: 300 },
    ]);
  });
});
