import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../test/builders.ts";
import { carryFixture, monthly, RECENT } from "../../test/carry.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";
import { runSync } from "../sync.ts";

const path = (id: string) => `/schedule/${encodeURIComponent(id)}`;

const carriedGym = async () => {
  const f = await carryFixture();
  await f.ledger.upsertTransactions(monthly("Gym", "10", RECENT, -3000));
  await f.stream({
    id: "gym|c1",
    merchant: "Gym",
    amountCents: -3000,
    lastDate: "2030-01-10",
    nextDate: "2030-02-10",
  } as never);
  await f.decide("gym|c1", "confirmed", "2030-01-15T00:00:00Z");
  const list = async () => (await f.send("GET", "/schedule")).body.entries;
  const [entry] = await list();
  return { ...f, list, id: entry.id as string };
};

describe("the old Recurring switch after the schedule was edited", () => {
  it("updates its own entry instead of adding a second", async () => {
    const f = await carriedGym();
    await f.send("PATCH", path(f.id), { amountCents: -6000 });
    await f.decide("gym|c1", "confirmed", "2030-02-02T00:00:00Z");
    expect(await f.list()).toHaveLength(1);
  });

  it("applies a later switch to that entry", async () => {
    const f = await carriedGym();
    await f.send("PATCH", path(f.id), { amountCents: -6000, payees: ["Gym Club"] });
    await f.decide("gym|c1", "rejected", "2099-01-01T00:00:00Z");
    expect(await f.list()).toMatchObject([{ id: f.id, state: "dismissed" }]);
  });
});

describe("work that races or reaches back", () => {
  it("reads the payments of an old range for get_schedule", async () => {
    const f = await scheduleFixture();
    const { ids } = await f.add({ ...POWER, anchor: "2028-01-05" });
    await f.ledger.upsertTransactions(
      ["01", "02", "03", "04", "05", "06"].map((m) =>
        makeTransaction({
          id: `p${m}`,
          date: `2028-${m}-05`,
          amountCents: -9000,
          merchant: "City Power",
        }),
      ),
    );
    await f.send("POST", "/schedule/decide", {
      decisions: [{ id: ids[0], decision: "end", endsOn: "2028-06-05" }],
    });
    const got = (await f.call("get_schedule", { from: "2028-01-01", to: "2028-06-30" })) as any;
    expect(got.value.entries[0].status).not.toBe("late");
  });

  it("does not double an entry added while sync runs", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const sync = runSync(f.ledger, [], "2030-02-02", () => "2030-02-02T12:00:00Z");
    for (let i = 0; i < 18; i++) await null;
    await f.send("POST", "/schedule", {
      entries: [
        {
          ...POWER,
          name: "Streamly",
          amountCents: -1500,
          anchor: "2030-02-20",
          cadence: { every: "month", interval: 1, day: 20 },
        },
      ],
    });
    await sync;
    expect(await f.stored()).toHaveLength(1);
  });
});
