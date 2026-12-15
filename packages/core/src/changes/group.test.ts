import { describe, expect, it } from "vitest";
import { type ChangeEntry, groupChanges } from "./group.ts";
import { type ChangeActor, type ChangeBatch, type ChangeRow, WHOLE_RECORD } from "./types.ts";

const you: ChangeActor = { kind: "user" };
const agent: ChangeActor = { kind: "agent", clientId: "a1", name: "Claude" };

const edit = (id: string, before: string, after: string, entityId = "pref:a"): ChangeRow => ({
  entity: "setting",
  entityId,
  field: "value_json",
  before,
  after,
  label: id,
});

const batch = (id: string, rows: ChangeRow[], actor: ChangeActor = you): ChangeBatch => ({
  id,
  at: `2030-12-10T07:${id.padStart(2, "0")}:00Z`,
  actor,
  rows,
});

const created = (value: string, entityId = "pref:a"): ChangeRow => ({
  entity: "setting",
  entityId,
  field: WHOLE_RECORD,
  before: null,
  after: { key: "a", value_json: value },
});

const groups = (entries: ChangeEntry[]) =>
  entries.flatMap((e) => (e.kind === "group" ? [e.group] : []));

describe("groupChanges", () => {
  it("merges a created setting with later changes into one Created group", () => {
    const list = [
      batch("3", [edit("x", "true", "false")]),
      batch("2", [edit("x", "false", "true")]),
      batch("1", [created("false")]),
    ];
    const [group] = groups(groupChanges(list));
    expect(group?.batches.map((b) => b.id)).toEqual(["3", "2", "1"]);
    expect(group?.created).toBe(true);
    expect(group?.noNet).toBe(false);
    expect(group?.rows).toEqual([
      expect.objectContaining({
        field: WHOLE_RECORD,
        before: null,
        after: { key: "a", value_json: "false" },
      }),
    ]);
  });

  it("merges several changes to an existing setting from first before to final after", () => {
    const list = [
      batch("3", [edit("x", "b", "c")]),
      batch("2", [edit("x", "a", "b")]),
      batch("1", [edit("x", "z", "a")]),
    ];
    const [group] = groups(groupChanges(list));
    expect(group?.created).toBe(false);
    expect(group?.noNet).toBe(false);
    expect(group?.rows).toEqual([expect.objectContaining({ before: "z", after: "c" })]);
  });

  it("marks a group that ends where it started as no net change", () => {
    const list = [batch("2", [edit("x", "b", "a")]), batch("1", [edit("x", "a", "b")])];
    const [group] = groups(groupChanges(list));
    expect(group?.noNet).toBe(true);
    expect(group?.rows).toEqual([]);
  });

  it("starts a new group when another target lands in between", () => {
    const list = [
      batch("3", [edit("x", "b", "a")]),
      batch("2", [edit("y", "1", "2", "pref:b")]),
      batch("1", [edit("x", "a", "b")]),
    ];
    const entries = groupChanges(list);
    expect(groups(entries)).toEqual([]);
    expect(entries.map((e) => e.kind)).toEqual(["batch", "batch", "batch"]);
  });

  it("does not merge across actors", () => {
    const list = [batch("2", [edit("x", "b", "a")], agent), batch("1", [edit("x", "a", "b")])];
    expect(groups(groupChanges(list))).toEqual([]);
  });

  it("leaves sync, rule, session and undo batches as their own rows", () => {
    const sync = { ...batch("4", []), actor: { kind: "sync", source: "plaid" } as ChangeActor };
    const rule = batch("3", [edit("x", "a", "b")], { kind: "rule", ruleId: "r", name: "R" });
    const sessioned = { ...batch("2", [edit("x", "b", "c")]), sessionId: "s" };
    const undo = { ...batch("1", [edit("x", "c", "d")]), undoes: "0" };
    const entries = groupChanges([sync, rule, sessioned, undo]);
    expect(entries.map((e) => e.kind)).toEqual(["batch", "batch", "batch", "batch"]);
  });

  it("keeps undone changes apart from live ones", () => {
    const list = [
      batch("3", [edit("x", "b", "a")]),
      { ...batch("2", [edit("x", "c", "b")]), undoneBy: "u" },
      { ...batch("1", [edit("x", "d", "c")]), undoneBy: "u" },
    ];
    const entries = groupChanges(list);
    expect(entries.map((e) => e.kind)).toEqual(["batch", "group"]);
    expect(groups(entries)[0]?.undoneBy).toBe("u");
  });

  it("leaves a lone change as a batch", () => {
    expect(groupChanges([batch("1", [edit("x", "a", "b")])]).map((e) => e.kind)).toEqual(["batch"]);
  });
});
