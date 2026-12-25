import { addDays, createAccount } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { testContext } from "../../test/mcp.ts";
import { limitStore } from "../mcp/limits.ts";
import { TOOLS } from "../mcp/registry.ts";
import { runTool } from "../mcp/run.ts";
import { d1Ledger } from "./ledger.ts";

const START = "2030-09-01";
const LINKED = "2030-11-01";
const CLOSED = "2030-11-10";
const LUMP = "monarch:lump";

const account = (id: string, balanceCents: number, source: "monarch" | "plaid") =>
  makeAccount({
    id: `${source}:${id}`,
    source,
    externalId: id,
    type: source === "monarch" || id !== "cash" ? "investment" : "cash",
    name: id,
    balanceCents,
  });

const world = async (part = true) => {
  const db = testD1();
  let today = LINKED;
  const ledger = d1Ledger(db, () => `${today}T12:00:00Z`);
  const lump = account("lump", 1_000_000, "monarch");
  const bank = [account("ira", 300_000, "plaid"), account("cash", 5_000, "plaid")];
  await ledger.upsertAccounts([lump, ...bank]);
  const record = async (accounts: (typeof lump)[], day: string) =>
    ledger.recordBalances(
      accounts.map((a) => ({ accountId: a.id, date: day, balanceCents: a.balanceCents })),
    );
  for (let day = START; day < LINKED; day = addDays(day, 1)) await record([lump], day);
  await record(bank, LINKED);
  if (part)
    await ledger.replaceAccount({
      account: LUMP,
      parts: ["plaid:ira"],
      closes: false,
      on: today,
    });
  for (let day = LINKED; day <= CLOSED; day = addDays(day, 1))
    await record(part ? [lump, ...bank] : [lump, ...bank], day);
  today = CLOSED;
  const worth = async () =>
    Object.fromEntries(
      (await ledger.netWorth("2000-01-01", today, { backfill: true })).map((p) => [
        p.date,
        p.assetsCents + p.liabilitiesCents,
      ]),
    );
  const whole = async () => (await ledger.accounts()).find((a) => a.id === LUMP);
  return { db, ledger, worth, whole };
};

describe("closing an imported account that parts took from", () => {
  it("takes the rest out of net worth on that day and keeps the history", async () => {
    const w = await world();
    const before = await w.worth();
    expect((await w.ledger.closeAccount(LUMP, CLOSED)).ok).toBe(true);
    const after = await w.worth();
    expect(after[CLOSED]).toBe((before[CLOSED] as number) - 700_000);
    expect({ ...after, [CLOSED]: before[CLOSED] }).toEqual(before);
    expect((await w.whole())?.closedOn).toBe(CLOSED);
  });

  it("comes back whole with Undo", async () => {
    const w = await world();
    const before = await w.worth();
    const closed = await w.ledger.closeAccount(LUMP, CLOSED);
    if (!closed.ok) throw new Error(closed.message);
    expect((await w.ledger.undoChange(closed.plan.changeId ?? "", false)).kind).toBe("done");
    expect(await w.worth()).toEqual(before);
    expect(await w.whole()).toMatchObject({ balanceCents: 700_000 });
    expect((await w.whole())?.closedOn).toBeUndefined();
  });

  it("is refused while nothing has replaced part of it", async () => {
    const w = await world(false);
    expect(await w.ledger.closeAccount(LUMP, CLOSED)).toMatchObject({ code: "invalid_input" });
  });

  it("tells an assistant what it takes out of net worth first", async () => {
    const w = await world();
    const tool = TOOLS.find((t) => t.name === "update_account");
    if (!tool) throw new Error("no update_account");
    const now = new Date(`${CLOSED}T12:00:00Z`);
    const { ctx, context } = testContext({ db: w.db, now, tool: tool.name });
    const limits = limitStore(w.db, ctx.connection.id, now, "UTC", () => "h1");
    const args = { account: LUMP, closed: true, dry_run: true };
    const said = await runTool(tool, args, context, limits);
    expect(said).toMatchObject({
      ok: true,
      value: {
        report: ["Net worth in cents now 1005000, after 305000, difference -700000"],
      },
    });
    expect((await w.whole())?.closedOn).toBeUndefined();
  });

  it("tells an assistant the same before closing an account made by hand", async () => {
    const w = await world();
    const jar = { id: "hand:jar", name: "Jar", type: "cash" as const, balance_cents: 90_000 };
    await w.ledger.run(createAccount, { ...jar, today: LINKED });
    const tool = TOOLS.find((t) => t.name === "update_account");
    if (!tool) throw new Error("no update_account");
    const now = new Date(`${CLOSED}T12:00:00Z`);
    const { ctx, context } = testContext({ db: w.db, now, tool: tool.name });
    const limits = limitStore(w.db, ctx.connection.id, now, "UTC", () => "h1");
    const args = { account: jar.id, closed: true, dry_run: true };
    expect(await runTool(tool, args, context, limits)).toMatchObject({
      ok: true,
      value: {
        report: ["Net worth in cents now 1095000, after 1005000, difference -90000"],
      },
    });
  });

  it("is open to an assistant", async () => {
    const w = await world();
    const tool = TOOLS.find((t) => t.name === "update_account");
    if (!tool) throw new Error("no update_account");
    const now = new Date(`${CLOSED}T12:00:00Z`);
    const { ctx, context } = testContext({ db: w.db, now, tool: tool.name });
    const limits = limitStore(w.db, ctx.connection.id, now, "UTC", () => "h1");
    const said = await runTool(tool, { account: LUMP, closed: true }, context, limits);
    expect(said).toMatchObject({ ok: true });
    expect((await w.whole())?.closedOn).toBe(CLOSED);
  });
});
