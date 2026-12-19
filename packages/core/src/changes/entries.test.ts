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
