import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { activityViews } from "./index.ts";

type Shown = Record<string, any>;

const context = { snapshot: demoSnapshot(), today: DEMO_TODAY };
const view = (params: Shown = {}): Shown =>
  activityViews.activity?.(context, { demo: true, ...params }) as Shown;
const result = (params: Shown): Shown => activityViews.activityResult?.(context, params) as Shown;
const rows = (v: Shown): Shown[] =>
  v.days.flatMap((d: Shown) => d.rows.flatMap((r: Shown) => [r, ...r.rows]));
const row = (v: Shown, id: string): Shown => rows(v).find((r) => r.id === id) as Shown;

describe("the activity view", () => {
  it("draws days, a session with its changes, a bank run and a group", () => {
    const v = view();
    expect(v.days.map((d: Shown) => d.title).length).toBeGreaterThan(1);
    expect(new Set(rows(v).map((r) => r.kind))).toEqual(
      new Set(["batch", "session", "run", "group"]),
    );
    expect(row(v, "session:s1").count).toBe("2 changes");
    expect(row(v, "session:s1").undo.label).toBe("Undo session");
    expect(v.next).toBeNull();
  });

  it("gives a change its before, after, amount and detail rows", () => {
    const c1 = row(view(), "c1");
    expect(c1).toMatchObject({ title: "Cafe Verde", from: "Groceries", to: "Restaurants" });
    expect(c1.amount.text).toBe("$42");
    expect(c1.details).toHaveLength(1);
    expect(c1.undo).toMatchObject({ label: "Undo", path: "api/changes/c1/undo" });
    expect(row(view(), "c2").more).toBe("3 more");
  });

  it("undoes a change in demo, then redoes it", () => {
    const op = row(view(), "c1").undo.op;
    const undone = view({ ops: [op] });
    expect(row(undone, "c1").undone).toBe("Undone");
    expect(result({ demo: true, ops: [op] }).toast).toBe("Undid Cafe Verde");
    const redo = row(undone, "c1").redo;
    const back = view({ ops: [op, redo.op] });
    expect(row(back, "c1").undone).toBeNull();
    expect(result({ demo: true, ops: [op, redo.op] }).toast).toBe("Redid Cafe Verde");
  });

  it("counts the rows a session undo skips", () => {
    const op = row(view(), "session:s1").undo.op;
    expect(row(view({ ops: [op] }), "session:s1")).toMatchObject({
      undone: "Undone",
      undo: null,
      skipped: "1 skipped, changed since",
    });
    expect(result({ demo: true, ops: [op] }).toast).toBe("Undid session, 1 skipped, changed since");
  });

  it("pauses the bank after a run undo and lets it resume", () => {
    const run = rows(view()).find((r) => r.kind === "run" && r.undo) as Shown;
    const paused = view({ ops: [run.undo.op] });
    expect(paused.paused.map((p: Shown) => p.name)).toEqual([run.title]);
    expect(result({ demo: true, ops: [run.undo.op] }).toast).toBe(`Undid sync for ${run.title}`);
    const resumed = view({ ops: [run.undo.op, paused.paused[0].resume.op] });
    expect(resumed.paused).toEqual([]);
  });

  it("undoes a group as one", () => {
    const group = rows(view()).find((r) => r.kind === "group" && r.undo) as Shown;
    expect(group.undo.path).toBe("api/changes/group/undo");
    expect(JSON.parse(group.undo.body).ids).toHaveLength(5);
    const after = view({ ops: [group.undo.op] });
    expect(row(after, group.id).undone).toBe("Undone");
  });

  it("filters by connection and names it", () => {
    const v = view({ connection: "conn1" });
    expect(v.filter).toEqual({ name: "Claude" });
    expect(rows(v).every((r) => r.actor.kind === "agent")).toBe(true);
    expect(view({ connection: "app" }).filter).toEqual({ name: "App" });
  });

  it("reads pages from the server and asks for the next", () => {
    const batch = {
      id: "b1",
      at: "2030-01-02T10:00:00Z",
      actor: { kind: "user" },
      rows: [],
    };
    const empty = view({ demo: false });
    expect(empty).toMatchObject({ next: "api/changes?limit=50", days: [], empty: null });
    const v = view({ demo: false, pages: [JSON.stringify({ batches: [batch], next: "b1" })] });
    expect(v).toMatchObject({ next: "api/changes?limit=50&before=b1", oldest: "b1", ids: ["b1"] });
    const none = view({ demo: false, pages: [JSON.stringify({ batches: [], next: null })] });
    expect(none).toMatchObject({ empty: "Nothing yet", next: null });
  });

  it("says why the server refused an undo", () => {
    const refused = (message: string, kind = "batch") =>
      result({ status: 409, message, done: "Undid x", kind }).toast;
    expect(refused("change already undone")).toBe("Already undone");
    expect(refused("this cannot be undone on its own")).toBe(
      "This cannot be undone on its own. Nothing was undone.",
    );
    expect(refused("row 3 differs")).toBe("That item changed since. Nothing was undone.");
    expect(refused("sync is running", "run")).toBe("sync is running");
    expect(result({ status: 500, message: "The server answered 500", done: "x" }).toast).toBe(
      "The server answered 500",
    );
    expect(
      result({ status: 200, body: JSON.stringify({ skipped: [{}, {}] }), done: "Undid x" }),
    ).toEqual({ ok: true, toast: "Undid x, 2 skipped, changed since", skipped: 2 });
  });
});
