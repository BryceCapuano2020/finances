import {
  breakdownView,
  neverPostedIds,
  type PeriodKind,
  periodOf,
  type Snapshot,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { getSpending } from "./tools/read/spending.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const EXACT = { whole: false };

const older = ["2027", "2028"].flatMap((year) =>
  ["01", "04", "07", "10"].flatMap((month, i) =>
    ["c1", "c2"].map((categoryId, j) =>
      makeTransaction({
        id: `old-${year}-${month}-${categoryId}`,
        date: `${year}-${month}-1${j}`,
        amountCents: -(1_000 + i * 70 + j * 13),
        categoryId,
      }),
    ),
  ),
);

const slicesOf = (snapshot: Snapshot, from: string, to: string) => {
  const view = breakdownView(snapshot, from, to, EXACT);
  return {
    total_cents: view.totalCents,
    slices: view.slices.map((x) => [x.name, x.cents]),
  };
};

describe("get_spending's Breakdown for a period the Overview opens", () => {
  it.each([
    ["day", "2030-02-09"],
    ["week", "2030-01-14"],
    ["year", "2029-06-01"],
    ["year", "2030-02-01"],
    ["week", "2028-01-10"],
    ["year", "2027-03-01"],
  ] as [PeriodKind, string][])("matches the screen for the %s of %s", async (kind, date) => {
    const w = await screenWorld(older);
    const { start, end } = periodOf(kind, date);
    const screen = await w.screen();
    const held = start >= "2029-02-01" || (kind === "year" && end >= "2029-02-01");
    const expected = slicesOf(
      held ? screen : await w.ledger.snapshot("0000-01-01", TODAY),
      start,
      end,
    );
    expect(expected.slices.length).toBeGreaterThan(0);
    const { breakdown } = await w.read(getSpending, { from: start, to: end });
    expect({
      total_cents: breakdown.total_cents,
      slices: breakdown.slices.map((x: any) => [x.name, x.spent_cents]),
    }).toEqual(expected);
  });
});

describe("search_transactions on a row that never posted", () => {
  it("tells it from a row the person excluded, as the list does", async () => {
    const w = await screenWorld();
    await w.ledger.upsertAccounts([
      makeAccount({ id: "plaid:card", source: "plaid", externalId: "card" }),
    ]);
    const on = (id: string, date: string, over = {}) =>
      makeTransaction({ id, date, accountId: "plaid:card", amountCents: -2_500, ...over });
    await w.ledger.upsertTransactions([
      on("plaid:first", "2030-01-02", { amountCents: -100 }),
      on("monarch:ghost", "2030-01-10", { pending: true }),
      on("monarch:dropped", "2030-01-12", { amountCents: -900 }),
      on("plaid:last", "2030-01-30", { amountCents: -300 }),
    ]);
    await w.ledger.setOverride("monarch:dropped", { countAsSpending: false });
    expect([...neverPostedIds(await w.screen())]).toEqual(["monarch:ghost"]);
    const { rows } = await w.read(searchTransactions, { account: ["plaid:card"] });
    const flags = Object.fromEntries(
      rows.map((r: any) => [r.id, [r.count_as_spending, r.never_posted]]),
    );
    expect(flags["monarch:ghost"]).toEqual([false, true]);
    expect(flags["monarch:dropped"]).toEqual([false, undefined]);
    expect(flags["plaid:first"]).toEqual([undefined, undefined]);
  });
});
