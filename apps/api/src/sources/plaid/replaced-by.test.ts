import { addDays, netWorthView } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { runSync } from "../../sync.ts";
import { openEarlierAccounts } from "./link-preview.ts";

const START = "2030-09-01";
const DAY_ONE = "2030-11-01";

const imported = (id: string, balanceCents: number) =>
  makeAccount({
    id: `monarch:${id}`,
    source: "monarch",
    externalId: id,
    type: "investment",
    name: id,
    balanceCents,
  });

const bank = (id: string, balanceCents: number) =>
  makeAccount({
    id: `plaid:${id}`,
    source: "plaid",
    externalId: id,
    type: "investment",
    name: id,
    balanceCents,
  });

const world = async () => {
  const db = testD1();
  let today = DAY_ONE;
  const ledger = d1Ledger(db, () => `${today}T12:00:00Z`);
  const lump = imported("lump", 1_000_000);
  await ledger.upsertAccounts([lump, imported("ira-one", 300_000), imported("ira-two", 200_000)]);
  for (let date = START; date < DAY_ONE; date = addDays(date, 1))
    await ledger.recordBalances(
      [lump, imported("ira-one", 300_000), imported("ira-two", 200_000)].map((a) => ({
        accountId: a.id,
        date,
        balanceCents: a.balanceCents,
      })),
    );
  const link = async (day: string, accounts: ReturnType<typeof bank>[]) => {
    today = day;
    await ledger.upsertAccounts(accounts);
    await ledger.recordBalances(
      accounts.map((a) => ({ accountId: a.id, date: day, balanceCents: a.balanceCents })),
    );
    for (const a of accounts)
      await db
        .prepare(
          "INSERT INTO plaid_account_links (plaid_account_id, item_id, confirmed_at) VALUES (?, ?, ?)",
        )
        .bind(a.id, `item-${a.externalId}`, `${day}T12:00:00Z`)
        .run();
  };
  const replace = (parts: string[], closes: boolean) =>
    ledger.replaceAccount({
      account: lump.id,
      parts: parts.map((id) => `plaid:${id}`),
      closes,
      on: today,
    });
  const view = async () => {
    const points = await ledger.netWorth("2000-01-01", today, { backfill: true, perAccount: true });
    return netWorthView(points, await ledger.linkedAccounts(), today, "ALL", { whole: false });
  };
  const rest = async () => (await ledger.accounts()).find((a) => a.id === lump.id)?.balanceCents;
  return { db, ledger, link, replace, view, rest };
};

const totals = (view: Awaited<ReturnType<Awaited<ReturnType<typeof world>>["view"]>>) =>
  new Set(view.series.map((p) => p.cents));

describe("an imported account replaced by accounts linked on different days", () => {
  it("shrinks by each part, so the total never moves", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    expect((await w.replace(["roth"], false)).ok).toBe(true);
    expect(await w.rest()).toBe(400_000);
    await w.link("2030-11-04", [bank("brokerage", 400_000)]);
    await w.replace(["brokerage"], true);
    const view = await w.view();
    expect(totals(view)).toEqual(new Set([1_500_000]));
    expect(view.changeCents).toBe(0);
  });

  it("no longer offers it for a one to one match", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.replace(["roth"], false);
    const open = (await openEarlierAccounts(w.db)).map((a) => a.id);
    expect(open).not.toContain("monarch:lump");
    expect(open).toContain("monarch:ira-one");
  });

  it("counts the rest as a change on the day the person says that was all", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.replace(["roth"], false);
    await w.link("2030-11-04", [bank("brokerage", 300_000)]);
    await w.replace(["brokerage"], true);
    const view = await w.view();
    expect(view.changeCents).toBe(-100_000);
    expect(view.series.at(-1)?.cents).toBe(1_400_000);
  });

  it("ends at zero when the banks hold more, and counts the more as a change", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.replace(["roth"], false);
    await w.link("2030-11-04", [bank("brokerage", 700_000)]);
    await w.replace(["brokerage"], false);
    expect(await w.rest()).toBe(0);
    expect((await w.view()).changeCents).toBe(300_000);
  });

  it("gives a part back when the replacement is undone", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    const replaced = await w.replace(["roth"], false);
    if (!replaced.ok) throw new Error(replaced.message);
    await w.ledger.undoChange(replaced.plan.changeId ?? "", false);
    expect(await w.rest()).toBe(1_000_000);
  });

  it("gives the middle part back to a lump already closed", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 500_000)]);
    await w.replace(["roth"], false);
    await w.link("2030-11-08", [bank("brokerage", 300_000)]);
    const middle = await w.replace(["brokerage"], false);
    await w.link("2030-11-15", [bank("rollover", 200_000)]);
    await w.replace(["rollover"], true);
    if (!middle.ok) throw new Error(middle.message);
    await w.ledger.undoChange(middle.plan.changeId ?? "", false);
    const lump = (await w.ledger.accounts()).find((a) => a.id === "monarch:lump");
    expect(lump).toMatchObject({ balanceCents: 300_000 });
    expect(lump?.closedOn).toBeUndefined();
  });

  it("takes a part once over several daily syncs", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.replace(["roth"], false);
    for (const day of ["2030-11-02", "2030-11-03", "2030-11-04"]) {
      await w.link(day, []);
      await runSync(w.ledger, [], day);
    }
    expect(await w.rest()).toBe(400_000);
    expect(totals(await w.view())).toEqual(new Set([1_500_000]));
  });

  it("takes the first known balance and its day when marked later", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.link("2030-11-04", []);
    await w.ledger.upsertAccounts([bank("roth", 630_000)]);
    await w.ledger.recordBalances([
      { accountId: "plaid:roth", date: "2030-11-04", balanceCents: 630_000 },
    ]);
    await w.replace(["roth"], false);
    expect(await w.rest()).toBe(400_000);
    const view = await w.view();
    expect(view.series.find((p) => p.date === "2030-11-01")?.cents).toBe(1_500_000);
    expect(view.series.at(-1)?.cents).toBe(1_530_000);
  });

  it("waits for a balance before an account can be part of another", async () => {
    const w = await world();
    await w.link("2030-11-01", []);
    await w.ledger.upsertAccounts([bank("roth", 0)]);
    const outcome = await w.replace(["roth"], false);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.message).toContain("no balance yet");
    await w.ledger.recordBalances([
      { accountId: "plaid:roth", date: "2030-11-01", balanceCents: 600_000 },
    ]);
    expect((await w.replace(["roth"], false)).ok).toBe(true);
    expect(await w.rest()).toBe(400_000);
  });

  it("is for investment accounts only", async () => {
    const w = await world();
    await w.ledger.upsertAccounts([
      makeAccount({ id: "plaid:card", source: "plaid", externalId: "card", type: "credit" }),
    ]);
    const refused = await w.replace(["card"], false);
    expect(refused).toMatchObject({ ok: false });
    expect(await w.rest()).toBe(1_000_000);
  });

  it("takes a part once, and refuses an account matched elsewhere", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.replace(["roth"], false);
    await w.replace(["roth"], false);
    expect(await w.rest()).toBe(400_000);
    await w.db
      .prepare("UPDATE plaid_account_links SET monarch_account_id = 'monarch:ira-one'")
      .run();
    expect((await w.replace(["roth"], false)).ok).toBe(false);
  });
});
