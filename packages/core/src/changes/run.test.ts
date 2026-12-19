import { describe, expect, it } from "vitest";
import { runSummary, sessionPending } from "./run.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

const row = (entityId: string, entity: ChangeRow["entity"] = "transaction"): ChangeRow => ({
  entity,
  entityId,
  field: "category_id",
  before: "a",
  after: "b",
});

const batch = (id: string, rows: ChangeRow[], over: Partial<ChangeBatch> = {}): ChangeBatch => ({
  id,
  at: "2030-12-02T09:00:00Z",
  actor: { kind: "agent", clientId: "c", name: "Claude" },
  rows,
  sessionId: "s1",
  ...over,
});

describe("runSummary", () => {
  const table: [
    string,
    ChangeBatch[],
    { changeCount: number; rowsChanged: number; undone: boolean },
  ][] = [
    ["a run with no batches is not undone", [], { changeCount: 0, rowsChanged: 0, undone: false }],
    [
      "counts batches and rows",
      [batch("a", [row("t1"), row("t2")]), batch("b", [row("t3")])],
      { changeCount: 2, rowsChanged: 3, undone: false },
    ],
    [
      "counts a repeated record once",
      [batch("a", [row("t1")]), batch("b", [row("t1")])],
      { changeCount: 2, rowsChanged: 1, undone: false },
    ],
    [
      "counts one record in two tables twice",
      [batch("a", [row("t1"), row("t1", "category")])],
      { changeCount: 1, rowsChanged: 2, undone: false },
    ],
    [
      "skips undo batches",
      [batch("a", [row("t1")], { undoneBy: "u" }), batch("u", [row("t1")], { undoes: "a" })],
      { changeCount: 1, rowsChanged: 1, undone: true },
    ],
    [
      "one pending batch keeps the run live",
      [
        batch("a", [row("t1")], { undoneBy: "u" }),
        batch("b", [row("t2")]),
        batch("u", [row("t1")], { undoes: "a" }),
      ],
      { changeCount: 2, rowsChanged: 2, undone: false },
    ],
  ];
  it.each(table)("%s", (_, batches, expected) => {
    expect(runSummary(batches)).toEqual(expected);
  });
});

describe("sessionPending", () => {
  it("lists writes that are neither undos nor undone", () => {
    const list = [
      batch("a", [row("t1")], { undoneBy: "u" }),
      batch("b", [row("t2")]),
      batch("u", [row("t1")], { undoes: "a" }),
    ];
    expect(sessionPending(list).map((b) => b.id)).toEqual(["b"]);
  });

  it("skips batches nothing can undo", () => {
    expect(sessionPending([batch("g", [row("x", "goal")])])).toEqual([]);
  });
});
