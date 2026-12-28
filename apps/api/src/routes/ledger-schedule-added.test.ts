import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeTransaction } from "../../test/builders.ts";
import { scheduleFixture } from "../../test/schedule.ts";

const TODAY = "2030-02-01";
const range = "/schedule?from=2029-01-01&to=2030-02-28";

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) }));
afterEach(() => vi.useRealTimers());

const monthly = (day: number) => ({ every: "month", interval: 1, day });

const bill = (anchor: string, over: object = {}) => ({
  kind: "bill",
  name: "Harbor Water",
  amountCents: -4_000,
  cadence: monthly(Number(anchor.slice(8))),
  anchor,
  ...over,
});

const fixture = async (paid: string[] = [], over: object = {}) => {
  const f = await scheduleFixture();
  await f.ledger.upsertTransactions(
    paid.map((date) =>
      makeTransaction({
        id: `w${date}`,
        date,
        amountCents: -4_000,
        merchant: "Harbor Water",
        rawDescription: "HARBOR WATER",
        categoryId: null,
        ...over,
      }),
    ),
  );
  const view = async () => (await f.send("GET", range)).body;
  const dues = async () =>
    ((await view()).dues as { dueOn: string; status: string }[]).map((d) => [d.dueOn, d.status]);
  const add = async (anchor: string, over: object = {}) => {
    const { ids } = await f.add(bill(anchor, over));
    return ids[0] as string;
  };
  const end = (id: string) =>
    f.send("POST", "/schedule/decide", { decisions: [{ id, decision: "end" }] });
  return { ...f, view, dues, addBill: add, end };
};

describe("a new entry with an old first date", () => {
  it("ends today when ended right after adding", async () => {
    const f = await fixture();
    const id = await f.addBill("2029-10-05");
    await f.end(id);
    expect(await f.stored()).toMatchObject([{ endsOn: TODAY }]);
    expect(await f.dues()).toEqual([]);
  });

  it("keeps its missed months when the payee was paying", async () => {
    const f = await fixture(["2029-07-05", "2029-08-05", "2029-09-05"]);
    await f.addBill("2029-07-05");
    expect((await f.stored())[0]?.anchor).toBe("2029-07-05");
    expect(await f.dues()).toContainEqual(["2029-10-05", "late"]);
  });

  it("is still offered as ended when its charges stopped", async () => {
    const f = await fixture(["2029-03-05", "2029-04-05", "2029-05-05"]);
    const id = await f.addBill("2029-03-05");
    expect((await f.view()).edits).toEqual([
      { entryId: id, reason: "ended", endsOn: "2029-05-05" },
    ]);
  });

  it("counts from its next date with no payment", async () => {
    const f = await fixture();
    await f.addBill("2029-10-05");
    expect(await f.dues()).toEqual([["2030-02-05", "due"]]);
  });

  it("does so through the tool too", async () => {
    const f = await fixture();
    await f.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "Harbor Water",
          amount_cents: -4_000,
          cadence: monthly(5),
          anchor: "2029-10-05",
        },
      ],
    });
    expect(await f.dues()).toEqual([["2030-02-05", "due"]]);
  });

  it("shows Late for one date inside the last cycle", async () => {
    const f = await fixture();
    await f.addBill("2030-01-05");
    expect(await f.dues()).toContainEqual(["2030-01-05", "late"]);
  });

  it("takes a charge filed in its category as a payment", async () => {
    const f = await fixture(["2029-09-05"], { merchant: "City Utility", categoryId: "c2" });
    await f.addBill("2029-09-05", { categoryId: "c2" });
    expect((await f.stored())[0]?.anchor).toBe("2029-09-05");
  });

  it("does not count from a pending charge, which still shows as paid", async () => {
    const f = await fixture(["2029-09-05"], { pending: true });
    await f.addBill("2029-09-05");
    expect(await f.dues()).toEqual([
      ["2029-09-05", "paid"],
      ["2030-02-05", "due"],
    ]);
  });

  it("keeps the typed date when it is added already ended", async () => {
    const f = await fixture();
    await f.addBill("2029-08-05", { endsOn: "2029-10-31" });
    expect((await f.stored())[0]?.anchor).toBe("2029-08-05");
  });

  it("leaves an entry that exists alone", async () => {
    const f = await fixture();
    const id = await f.addBill("2030-02-20");
    await f.send("PATCH", `/schedule/${encodeURIComponent(id)}`, { anchor: "2029-08-20" });
    expect((await f.stored())[0]?.anchor).toBe("2029-08-20");
  });
});

describe("bad input for a new entry with an old first date", () => {
  const whole = bill("2029-10-05");
  const tool = {
    kind: "bill",
    name: "Harbor Water",
    amount_cents: -4_000,
    cadence: monthly(5),
    anchor: "2029-10-05",
  };
  const bad: [keyof typeof whole, unknown][] = [
    ["kind", undefined],
    ["kind", 5],
    ["kind", null],
    ["name", undefined],
    ["name", 5],
    ["name", null],
    ["name", "   "],
    ["amountCents", undefined],
    ["amountCents", "-4000"],
    ["amountCents", null],
    ["amountCents", 4_000],
    ["cadence", undefined],
    ["cadence", "monthly"],
    ["cadence", null],
    ["anchor", undefined],
    ["anchor", 5],
    ["anchor", null],
    ["anchor", "2029-02-30"],
  ];
  const snake = (field: string) => (field === "amountCents" ? "amount_cents" : field);

  it.each(bad)("the route answers 400 for %s as %j", async (field, value) => {
    const f = await fixture();
    const sent = await f.send("POST", "/schedule", { entries: [{ ...whole, [field]: value }] });
    expect(sent.status).toBe(400);
    expect(sent.body.error).toContain(field);
    expect(await f.stored()).toEqual([]);
  });

  it.each(bad)("the tool refuses %s as %j", async (field, value) => {
    const f = await fixture();
    const called = await f.call("save_schedule_entry", {
      entries: [{ ...tool, [snake(field)]: value }],
    });
    expect(called).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(JSON.stringify(called)).toMatch(new RegExp(`${field}|${snake(field)}`));
    expect(await f.stored()).toEqual([]);
  });
});

describe("the day a new entry counts from", () => {
  const added = [{ anchor: "2029-10-05", countsFrom: TODAY }];

  it("ends a weekly entry today when ended right after adding", async () => {
    const f = await fixture();
    const id = await f.addBill("2029-10-03", { cadence: { every: "week", interval: 1 } });
    await f.end(id);
    expect(await f.stored()).toMatchObject([{ anchor: "2029-10-03", endsOn: TODAY }]);
    expect(await f.dues()).toEqual([]);
  });

  it("goes with Undo and comes back with redo", async () => {
    const f = await fixture();
    const { changeId } = await f.add(bill("2029-10-05"));
    expect(await f.stored()).toMatchObject(added);
    const undo = await f.send("POST", `/changes/${changeId}/undo`);
    expect(await f.stored()).toEqual([]);
    await f.send("POST", `/changes/${undo.body.id}/undo`);
    expect(await f.stored()).toMatchObject(added);
  });

  it("is restored by Undo of the edit that dropped it", async () => {
    const f = await fixture();
    const id = await f.addBill("2029-10-05");
    const path = `/schedule/${encodeURIComponent(id)}`;
    const edit = await f.send("PATCH", path, { anchor: "2030-02-20" });
    expect((await f.stored())[0]?.countsFrom).toBeUndefined();
    await f.send("POST", `/changes/${edit.body.changeId}/undo`);
    expect(await f.stored()).toMatchObject(added);
  });

  it("comes back when a deleted entry is restored", async () => {
    const f = await fixture();
    const id = await f.addBill("2029-10-05");
    const removed = await f.send("DELETE", `/schedule/${encodeURIComponent(id)}`);
    await f.send("POST", `/changes/${removed.body.changeId}/undo`);
    expect(await f.stored()).toMatchObject(added);
  });

  it("cannot be set on an entry that exists", async () => {
    const f = await fixture();
    const id = await f.addBill("2030-02-20");
    const path = `/schedule/${encodeURIComponent(id)}`;
    const sent = await f.send("PATCH", path, { countsFrom: "2030-03-01" });
    expect(sent.status).toBe(400);
    expect(sent.body.error).toContain("countsFrom");
  });
});
