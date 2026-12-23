import { describe, expect, it } from "vitest";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

const path = (id: string) => `/schedule/${encodeURIComponent(id)}`;

const fixture = async () => {
  const f = await scheduleFixture();
  const { ids } = await f.add(POWER);
  const id = ids[0] as string;
  const from = async () => (await f.stored())[0]?.amountFrom ?? null;
  return { ...f, id, from };
};

describe("the date an amount applies from", () => {
  it("is empty for a new entry and stays so when the amount does", async () => {
    const f = await fixture();
    expect(await f.from()).toBeNull();
    await f.send("PATCH", path(f.id), { name: "Power" });
    expect(await f.from()).toBeNull();
  });

  it("is today after an edit, and undo restores it", async () => {
    const f = await fixture();
    const edit = await f.send("PATCH", path(f.id), { amountCents: -12_000 });
    expect(await f.from()).toBe(new Date().toISOString().slice(0, 10));
    await f.send("POST", `/changes/${edit.body.changeId}/undo`);
    expect(await f.from()).toBeNull();
  });

  it("is what the caller gives, and the tools show and set it", async () => {
    const f = await fixture();
    await f.call("save_schedule_entry", {
      entries: [{ id: f.id, amount_cents: -12_000, amount_from: "2030-01-05" }],
    });
    const got = (await f.call("get_schedule", {})) as any;
    expect(got.value.entries[0].amount_from).toBe("2030-01-05");
  });
});

describe("an amount too large for the form", () => {
  const huge = -1_000_000_001;

  it("is refused by the route and the tool, and nothing changes", async () => {
    const f = await fixture();
    const sent = await f.send("PATCH", path(f.id), { amountCents: huge });
    expect(sent).toMatchObject({
      status: 400,
      body: { error: expect.stringContaining("too large") },
    });
    const called = await f.call("save_schedule_entry", {
      entries: [{ id: f.id, amount_cents: huge }],
    });
    expect(JSON.stringify(called)).toContain("too large");
    expect(await f.stored()).toMatchObject([{ amountCents: -9_000 }]);
  });
});
