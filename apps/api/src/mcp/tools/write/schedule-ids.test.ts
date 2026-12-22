import { describe, expect, it } from "vitest";
import { POWER, scheduleFixture } from "../../../../test/schedule.ts";

const item = {
  kind: "bill",
  name: "City Power",
  amount_cents: -9000,
  cadence: POWER.cadence,
  anchor: "2030-01-05",
};

type Dry = { value: { rows: { entity_id: string }[]; preview_handle?: string } };

describe("save_schedule_entry", () => {
  it("saves the id its dry run shows", async () => {
    const f = await scheduleFixture();
    const args = { entries: [item], idempotency_key: "k1" };
    const dry = (await f.call("save_schedule_entry", { ...args, dry_run: true })) as unknown as Dry;
    await f.call("save_schedule_entry", args);
    expect(`schedule:${(await f.stored())[0]?.id}`).toBe(dry.value.rows[0]?.entity_id);
  });

  it("gives the same item a new id when it is added again", async () => {
    const f = await scheduleFixture();
    await f.call("save_schedule_entry", { entries: [item, item] });
    await f.call("save_schedule_entry", { entries: [item] });
    expect(new Set((await f.stored()).map((e) => e.id)).size).toBe(3);
  });

  it("adds a payee and keeps the ones it has", async () => {
    const f = await scheduleFixture();
    const { ids } = await f.add(POWER);
    await f.call("save_schedule_entry", {
      entries: [{ id: ids[0], add_payees: ["City Power Co-op"] }],
    });
    expect((await f.stored())[0]?.payees).toEqual(["City Power", "City Power Co-op"]);
  });

  it("replaces the list with payees", async () => {
    const f = await scheduleFixture();
    const { ids } = await f.add(POWER);
    await f.call("save_schedule_entry", { entries: [{ id: ids[0], payees: ["Grid Co"] }] });
    expect((await f.stored())[0]?.payees).toEqual(["Grid Co"]);
  });
});

describe("get_schedule", () => {
  it("reports nothing a year for an entry that has ended", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, anchor: "2029-01-05", endsOn: "2029-06-05" });
    const found = (await f.call("get_schedule", {})) as unknown as {
      value: { entries: { yearly_cents: number }[] };
    };
    expect(found.value.entries.map((e) => e.yearly_cents)).toEqual([0]);
  });
});
