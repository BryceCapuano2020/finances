import { describe, expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { bank, world } from "../../../test/plaid/replaced-world.ts";
import { runSync } from "../../sync.ts";
import { openEarlierAccounts } from "./link-preview.ts";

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

  it("shows no bump once a late answer dates the part from its first balance", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("roth", 600_000)]);
    await w.link("2030-11-04", []);
    expect((await w.view()).series.at(-1)?.cents).toBe(2_100_000);
    const answered = await w.ledger.replaceAccount({
      account: "monarch:lump",
      parts: ["plaid:roth"],
      closes: false,
      on: "2030-11-01",
    });
    expect(answered.ok).toBe(true);
    const view = await w.view();
    expect(totals(view)).toEqual(new Set([1_500_000]));
    expect(view.changeCents).toBe(0);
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
