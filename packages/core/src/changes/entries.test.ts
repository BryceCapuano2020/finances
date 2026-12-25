import { describe, expect, it } from "vitest";
import { activityEntries } from "./entries.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

const row = (id: string): ChangeRow => ({
  entity: "transaction",
  entityId: id,
  field: "category_id",
  before: "a",
  after: "b",
});

const agent = { kind: "agent", clientId: "c", name: "Claude" } as const;

const at = (n: number, day = "2030-12-02") => `${day}T${String(n).padStart(2, "0")}:00:00Z`;

const batch = (id: string, over: Partial<ChangeBatch> = {}): ChangeBatch => ({
  id,
  at: at(Number(id.replace(/\D/g, "")) || 1),
  actor: { kind: "user" },
  rows: [row(`t-${id}`)],
  ...over,
});

const shape = (batches: ChangeBatch[]) =>
  activityEntries(batches).map((e) =>
    e.kind === "batch"
      ? e.batch.id
      : e.kind === "group"
        ? `group:${e.group.id}`
        : `${e.kind}:${e.batches.map((b) => b.id).join("+")}`,
  );

describe("activityEntries", () => {
  it("joins a run across a user edit and a sync, at its newest batch", () => {
    const list = [
      batch("9", { actor: agent, sessionId: "run" }),
      batch("8", { actor: { kind: "user" } }),
      batch("7", { actor: agent, sessionId: "run" }),
      batch("6", { actor: { kind: "sync", source: "plaid" }, sessionId: "sync-1" }),
      batch("5", { actor: agent, sessionId: "run" }),
    ];
    expect(shape(list)).toEqual(["session:9+7+5", "8", "run:6"]);
  });

  it("joins a run across two days", () => {
    const list = [
      batch("2", { actor: agent, sessionId: "run", at: at(1, "2030-12-03") }),
      batch("1", { actor: agent, sessionId: "run", at: at(23, "2030-12-02") }),
    ];
    expect(shape(list)).toEqual(["session:2+1"]);
  });

  it("keeps two sessions apart", () => {
    const list = [
      batch("4", { actor: agent, sessionId: "a" }),
      batch("3", { actor: agent, sessionId: "b" }),
      batch("2", { actor: agent, sessionId: "a" }),
    ];
    expect(shape(list)).toEqual(["session:4+2", "session:3"]);
  });

  it("joins only consecutive batches of one bank sync run", () => {
    const sync = { kind: "sync", source: "plaid" } as const;
    const list = [
      batch("4", { actor: sync, sessionId: "s" }),
      batch("3", { actor: sync, sessionId: "s" }),
      batch("2"),
      batch("1", { actor: sync, sessionId: "s" }),
    ];
    expect(shape(list)).toEqual(["run:4+3", "2", "run:1"]);
  });

  it("leaves plain batches in order", () => {
    expect(shape([batch("3"), batch("2"), batch("1")])).toEqual(["3", "2", "1"]);
  });
});

describe("a link made again", () => {
  const sync = (id: string, over: Partial<ChangeBatch> = {}) =>
    batch(id, { actor: { kind: "sync", source: "plaid" }, sessionId: "link:bank", ...over });
  const undo = (id: string, undoes: string) => batch(id, { undoes, rows: [] });

  it("is a run of its own, apart from the one undone before it", () => {
    const list = [
      sync("5"),
      sync("4"),
      sync("2", { undoneBy: "3" }),
      sync("1", { undoneBy: "3b" }),
    ];
    const all = [list[0], list[1], undo("3", "2"), undo("3b", "1"), list[2], list[3]];
    const entries = activityEntries(list, all as ChangeBatch[]);
    expect(entries.map((e) => (e.kind === "run" ? e.batches.map((b) => b.id) : e.kind))).toEqual([
      ["5", "4"],
      ["2", "1"],
    ]);
    const keys = entries.map((e) => (e.kind === "run" ? e.key : ""));
    expect(new Set(keys).size).toBe(2);
  });

  it("stays one run where an Undo left a batch with nothing to restore", () => {
    const list = [sync("2", { undoneBy: "3" }), sync("1")];
    const entries = activityEntries(list, [undo("3", "2"), ...list]);
    expect(entries).toHaveLength(1);
  });
});
