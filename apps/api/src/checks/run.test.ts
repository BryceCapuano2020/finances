import { addDays, todayIso } from "@finances/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { captureEvents } from "../../test/telemetry.ts";
import { d1Ledger } from "../db/ledger.ts";
import type { Env } from "../env.ts";
import { runScheduled } from "../index.ts";
import { syncThenCheck } from "./run.ts";

const ZONE = "America/Los_Angeles";
const START = "2030-03-01";
const MERCHANT = "Corner Cafe";

afterEach(() => vi.restoreAllMocks());

const world = async () => {
  const db = testD1();
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const events = captureEvents(db);
  let day = 0;
  let balance = 500_000;
  const at = (hour = 12) => new Date(`${addDays(START, day)}T${hour}:00:00Z`);
  const ledger = d1Ledger(db, () => at().toISOString());
  await ledger.upsertAccounts([
    makeAccount({ id: "plaid:chk", externalId: "chk", source: "plaid", name: "Test Checking" }),
  ]);
  await db.batch([
    db
      .prepare(
        "INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at) VALUES ('item-1', 'Test Bank', 'x', ?1, ?1)",
      )
      .bind(at().toISOString()),
    db.prepare("INSERT INTO plaid_item_accounts VALUES ('plaid:chk', 'item-1')"),
  ]);
  const row = async (id: string, cents: number) => {
    const date = todayIso(at(), ZONE);
    await ledger.upsertTransactions([
      makeTransaction({
        id,
        accountId: "plaid:chk",
        date,
        amountCents: cents,
        merchant: MERCHANT,
        rawDescription: MERCHANT,
        categoryId: null,
      }),
    ]);
  };
  const move = async (cents: number) => {
    balance += cents;
    await db.prepare("UPDATE accounts SET balance_cents = ?").bind(balance).run();
  };
  const sync = async () => {
    await db.prepare("UPDATE plaid_items SET last_synced_at = ?").bind(at().toISOString()).run();
    await ledger.recordBalances([
      { accountId: "plaid:chk", date: todayIso(at(), ZONE), balanceCents: balance },
    ]);
  };
  const run = (job = sync, hour = 12) =>
    syncThenCheck({ db, ledger, at: at(hour), timeZone: ZONE }, job);
  const days = async (n: number, each: (i: number) => Promise<unknown> = async () => undefined) => {
    for (let i = 0; i < n; i++) {
      day += 1;
      await each(i);
      await run();
    }
  };
  const spend = async (i: number) => {
    await row(`plaid:s${day}-${i}`, -700);
    await move(-700);
  };
  const raised = () => events.filter((e) => e.event === "alert.raised").map((e) => e.kind);
  return { db, events, error, row, move, run, days, spend, raised, sync, at };
};

describe("daily checks", () => {
  it("raises nothing over clean syncs", async () => {
    const w = await world();
    await w.days(12, w.spend);
    expect(w.raised()).toEqual([]);
    expect(w.events.filter((e) => e.event === "check.tie_out").at(-1)).toMatchObject({
      tenant: "owner",
      outcome: "ties",
    });
  });

  it("raises one alert for a missing row, not one a run", async () => {
    const w = await world();
    await w.days(10, w.spend);
    await w.move(-2_500);
    await w.days(15, w.spend);
    expect(w.raised()).toEqual(["tie_out"]);
    expect(w.error.mock.calls.map((c) => (c[0] as Error).message)).toEqual(["alert:tie_out"]);
  });

  it("raises one alert for a row the bank feed holds twice", async () => {
    const w = await world();
    await w.days(10, w.spend);
    await w.row("plaid:twin-a", -2_500);
    await w.row("plaid:twin-b", -2_500);
    await w.move(-2_500);
    await w.days(15);
    expect(w.raised()).toEqual(["tie_out"]);
  });

  it("raises one alert for a row the bank and an import both hold", async () => {
    const w = await world();
    await w.row("monarch:old", -1);
    await w.days(10, w.spend);
    await w.row("plaid:one", -2_500);
    await w.row("monarch:one", -2_500);
    await w.row("monarch:later", -2);
    await w.row("plaid:later", -3);
    await w.move(-2_503);
    await w.days(15);
    expect(w.raised()).toEqual(["duplicates"]);
  });

  it("raises again only after the cause cleared and came back", async () => {
    const w = await world();
    await w.days(10, w.spend);
    await w.move(-2_500);
    await w.days(8);
    await w.row("plaid:late", -2_500);
    await w.days(8);
    await w.move(-900);
    await w.days(8);
    expect(w.raised()).toEqual(["tie_out", "tie_out"]);
  });

  it("checks only in the daily slot, with sync alerts on every run", async () => {
    const w = await world();
    await w.db.prepare("UPDATE plaid_items SET error = 'ITEM_LOGIN_REQUIRED'").run();
    await w.run(w.sync, 18);
    await w.run(w.sync, 18);
    expect(w.events.map((e) => e.event)).toEqual(["alert.raised"]);
    expect(w.raised()).toEqual(["item_error"]);
  });

  it("still checks when the sync throws, and lets the error through", async () => {
    const w = await world();
    await w.days(2, w.spend);
    w.events.length = 0;
    await expect(w.run(() => Promise.reject(new Error("plaid down")))).rejects.toThrow(
      "plaid down",
    );
    expect(w.events.map((e) => e.event)).toEqual(
      expect.arrayContaining(["check.tie_out", "check.duplicates", "alert.raised"]),
    );
    expect(w.raised()).toEqual(["sync_failed"]);
  });

  it("never fails the sync when a check cannot run", async () => {
    const w = await world();
    await w.db.prepare("DROP TABLE check_snapshots").run();
    await w.run(async () => undefined);
    expect(w.error).toHaveBeenCalledWith("daily checks failed", expect.anything());
  });

  it("logs ids and counts only", async () => {
    const w = await world();
    await w.days(10, w.spend);
    await w.move(-2_500);
    await w.days(8);
    const logged = JSON.stringify(w.events);
    for (const secret of [
      "Test Checking",
      "Test Bank",
      MERCHANT,
      "plaid:",
      "item-1",
      "2500",
      "700",
    ])
      expect(logged).not.toContain(secret);
    const keys = new Set(w.events.flatMap((e) => Object.keys(e)));
    expect([...keys].sort()).toEqual([
      "accountRef",
      "count",
      "event",
      "kind",
      "likely",
      "outcome",
      "ref",
      "sure",
      "tenant",
      "traceId",
    ]);
  });

  it("runs after the scheduled sync", async () => {
    const db = testD1();
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await runScheduled({ DB: db, APP_TIME_ZONE: ZONE } as Env);
    expect(log.mock.calls.map((c) => c[0])).toContainEqual(
      expect.objectContaining({ event: "alert.raised", kind: "sync_failed", count: 1 }),
    );
  });
});
