import { describe, expect, it } from "vitest";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { testContext } from "../../../../test/mcp.ts";
import { call } from "../../../../test/mcp-read.ts";
import { scheduleFixture } from "../../../../test/schedule.ts";
import { getPlan } from "../read/plan.ts";

type Fixture = Awaited<ReturnType<typeof scheduleFixture>>;

const NOW = new Date("2030-02-01T12:00:00Z");

const bill = (name: string, amount_cents: number) => ({
  kind: "bill",
  name,
  amount_cents,
  category_id: "Household",
  cadence: { every: "month", interval: 1, day: 3 },
  anchor: "2030-01-03",
});

const done = async (f: Fixture, name: string, args: object) => {
  const out = await f.call(name, args);
  if (!out.ok) throw new Error(JSON.stringify(out.error));
  return out.value;
};

const twoBills = async () => {
  const f = await scheduleFixture();
  await done(f, "save_schedule_entry", {
    entries: [bill("Water Works", -4_000), bill("Gas Works", -1_000)],
  });
  return f;
};

const plan = async (f: Fixture, month?: string) => {
  const { ctx } = testContext({ db: f.db, now: NOW });
  const result = await call(getPlan, month ? { month } : {}, ctx);
  expect(result.isError).toBeFalsy();
  return result.data as Record<string, any>;
};

const states = async (f: Fixture) =>
  Object.fromEntries((await f.stored()).map((e) => [e.name, e.state]));

describe("stopping one bill", () => {
  it("gives each bill row its entry ids, and set_bill stops only that one", async () => {
    const f = await twoBills();
    const rows = (await plan(f)).bills.rows;
    const water = (await f.stored()).find((e) => e.name === "Water Works")?.id as string;
    expect(rows.flatMap((r: { entry_ids: string[] }) => r.entry_ids)).toContain(water);
    await done(f, "set_bill", { bill_id: water, is_bill: false });
    expect(await states(f)).toEqual({ "Water Works": "dismissed", "Gas Works": "confirmed" });
  });

  it("refuses a category that holds two bills and names both", async () => {
    const f = await twoBills();
    const out = await f.call("set_bill", { bill_id: "c2", is_bill: false });
    expect(out).toMatchObject({ ok: false, error: { code: "ambiguous_name" } });
    expect(JSON.stringify(out)).toContain("Gas Works");
    expect(await states(f)).toEqual({ "Water Works": "confirmed", "Gas Works": "confirmed" });
  });
});

describe("the plan month of an edited bill amount", () => {
  it("moves the month on screen, as the app does", async () => {
    const f = await scheduleFixture();
    await done(f, "save_schedule_entry", { entries: [bill("Water Works", -4_000)] });
    await done(f, "set_plan", {
      month: "2030-03",
      lines: [{ category: "c2", planned_cents: 4_000 }],
    });
    const id = (await f.stored())[0]?.id as string;
    await done(f, "save_schedule_entry", {
      entries: [{ id, amount_cents: -6_000 }],
      plan_month: "2030-03",
    });
    const line = async (month: string) =>
      (await plan(f, month)).lines.find((l: { category_id: string }) => l.category_id === "c2")
        ?.plan_line_cents;
    expect(await line("2030-03")).toBe(6_000);
    expect(await line("2030-02")).toBeUndefined();
  });
});

describe("categories turned off in the budget", () => {
  it("reads the list it replaces", async () => {
    const f = await scheduleFixture();
    await done(f, "set_plan", { month: "2030-02", off_category_ids: ["c2"] });
    expect((await plan(f)).off_category_ids).toEqual(["c2"]);
  });
});

describe("count as spending put back to undecided", () => {
  it("clears the flag in one change that undoes", async () => {
    const f = await writeFixture();
    const flag = async () => (await f.ledger.transactionById("t1"))?.countAsSpending ?? null;
    await f.call("update_transactions", { ids: ["t1"], set: { counts_as_spending: false } });
    expect(await flag()).toBe(false);
    const cleared = await f.call("update_transactions", {
      ids: ["t1"],
      clear_counts_as_spending: true,
    });
    expect(cleared).toMatchObject({ ok: true, value: { rows_changed: 1 } });
    expect(await flag()).toBeNull();
    await f.call("undo_change", { change_id: cleared.ok ? cleared.value.change_id : "" });
    expect(await flag()).toBe(false);
  });
});

describe("undo of another assistant's run", () => {
  it("says where the owner can undo it", async () => {
    const f = await writeFixture();
    await f.call("start_run", { run_id: "tidy", name: "Tidy" });
    const made = await f.call("update_transactions", {
      ids: ["t1"],
      set: { notes: "x" },
      run_id: "tidy",
    });
    const out = await f.call(
      "undo_change",
      { change_id: made.ok ? made.value.change_id : "" },
      { connectionId: "other" },
    );
    expect(out).toMatchObject({
      ok: false,
      error: { fix: expect.stringContaining("Activity") },
    });
  });
});
