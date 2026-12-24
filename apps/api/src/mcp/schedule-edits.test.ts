import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCategory, makeTransaction } from "../../test/builders.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-02-01T12:00:00Z") });
});
afterEach(() => vi.useRealTimers());

describe("get_schedule edits", () => {
  it("offers no rename for payments filed as a transfer, as the screen does", async () => {
    const f = await scheduleFixture();
    await f.add(POWER);
    await f.ledger.upsertCategories([
      makeCategory({ id: "moves", name: "Moves", kind: "transfer" }),
    ]);
    await f.ledger.upsertTransactions(
      ["2029-12-05", "2030-01-05"].map((date) =>
        makeTransaction({
          id: `m${date}`,
          date,
          amountCents: POWER.amountCents,
          merchant: "Harbor Vault",
          rawDescription: "HARBOR VAULT",
          categoryId: "moves",
        }),
      ),
    );
    const screen = await f.send("GET", "/schedule");
    const out = await f.call("get_schedule", {});
    const offered = (out as any).value?.data?.edits ?? (out as any).value?.edits;
    expect(offered.map((e: { reason: string }) => e.reason)).toEqual(
      screen.body.edits.map((e: { reason: string }) => e.reason),
    );
  });
});

describe("get_schedule rows", () => {
  it.each([
    ["bill", -9_000],
    ["paycheck", 90_000],
  ])("says of a %s what the screen says when transfers follow it", async (kind, amountCents) => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, kind, amountCents });
    await f.ledger.upsertCategories([
      makeCategory({ id: "moves", name: "Moves", kind: "transfer" }),
    ]);
    const charge = (date: string, merchant: string, categoryId: string | null) =>
      makeTransaction({
        id: `${merchant}${date}`,
        date,
        amountCents,
        merchant,
        rawDescription: merchant,
        categoryId,
      });
    await f.ledger.upsertTransactions([
      charge("2029-09-07", POWER.name, null),
      charge("2029-10-07", POWER.name, null),
      charge("2029-12-07", "Harbor Vault", "moves"),
      charge("2030-01-07", "Harbor Vault", "moves"),
    ]);
    const screen = await f.send("GET", "/schedule");
    const out = await f.call("get_schedule", {});
    const [listed] = ((out as any).value?.data ?? (out as any).value).entries;
    const [row] = [...screen.body.rows.bills, ...screen.body.rows.paychecks];
    expect(row.problem).toMatchObject({ type: "quiet" });
    expect([listed.problem, listed.next_due, listed.status]).toEqual([row.problem, null, null]);
  });
});

describe("get_schedule with from and to", () => {
  it("reads no further back for the rows than the screen does", async () => {
    const f = await scheduleFixture();
    await f.add(POWER);
    await f.ledger.upsertTransactions(
      ["2027-03-05", "2027-04-05"].map((date) =>
        makeTransaction({
          id: `old${date}`,
          date,
          amountCents: POWER.amountCents,
          merchant: POWER.name,
          rawDescription: POWER.name,
        }),
      ),
    );
    const range = { from: "2030-02-01", to: "2030-02-28" };
    const screen = await f.send("GET", `/schedule?from=${range.from}&to=${range.to}`);
    const out = await f.call("get_schedule", range);
    const [listed] = ((out as any).value?.data ?? (out as any).value).entries;
    const [row] = screen.body.rows.bills;
    expect(row.problem).toBeNull();
    expect([listed.problem, listed.next_due]).toEqual([row.problem, "2030-02-05"]);
  });
});

describe("get_schedule counts_from", () => {
  it("gives the day a new entry is owed from, as the screen stores it", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, anchor: "2029-10-05" });
    await f.add({ ...POWER, name: "Water", payees: ["Lantern Water"], anchor: "2030-02-20" });
    const screen = (await f.send("GET", "/schedule")).body.entries;
    const out = await f.call("get_schedule", {});
    const listed = (out as any).value?.data?.entries ?? (out as any).value?.entries;
    const days = (rows: any[], key: string) =>
      Object.fromEntries(rows.map((r) => [r.name, r[key] ?? null]));
    expect(days(listed, "counts_from")).toEqual(days(screen, "countsFrom"));
    expect(Object.values(days(listed, "counts_from"))).toContain(null);
    expect(Object.values(days(listed, "counts_from")).filter(Boolean)).toHaveLength(1);
  });

  it("cannot be written", async () => {
    const f = await scheduleFixture();
    await f.add(POWER);
    const [entry] = (await f.send("GET", "/schedule")).body.entries;
    const out = await f.call("save_schedule_entry", {
      entries: [{ id: entry.id, counts_from: "2030-03-01" }],
    });
    expect(out).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });
});

describe("get_schedule with a from", () => {
  it.each(["2029-01-01", "2027-03-01"])("says what the screen says from %s", async (from) => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, anchor: "2027-06-05" });
    await f.ledger.upsertTransactions([
      makeTransaction({
        id: "once",
        date: "2028-01-05",
        amountCents: POWER.amountCents,
        merchant: POWER.name,
        rawDescription: POWER.name,
      }),
    ]);
    const rows = async (args: Record<string, string>) => {
      const out = await f.call("get_schedule", args);
      return ((out as any).value?.data ?? (out as any).value).entries;
    };
    expect(await rows({ from, to: "2030-03-01" })).toEqual(await rows({}));
  });
});
