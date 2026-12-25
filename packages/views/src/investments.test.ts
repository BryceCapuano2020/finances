import { type Account, DEMO_TODAY, demoSnapshot, type Snapshot } from "@finances/core";
import { expect, it } from "vitest";
import { views } from "./index.ts";
import { sectionFigures } from "./investments.ts";

const shownHoldings = (snapshot: Snapshot, id: string) =>
  (views.account?.({ snapshot, today: DEMO_TODAY }, { id, demo: true }) as Record<string, any>)
    ?.account.holdings;

it("keeps a hidden account's cash row and shares", () => {
  const demo = demoSnapshot();
  // An account whose holdings cover less than its balance, so it has a cash row.
  const held = (id: string) =>
    demo.holdings
      .filter((h) => h.accountId === id)
      .reduce((sum, h) => sum + (h.valueCents ?? 0), 0);
  const id = demo.accounts.find((a) => held(a.id) > 0 && held(a.id) < a.balanceCents)?.id ?? "";
  const hidden = {
    ...demo,
    accounts: demo.accounts.map((a) => (a.id === id ? { ...a, hidden: true } : a)),
  };
  expect(shownHoldings(hidden, id)).toEqual(shownHoldings(demo, id));
});

it("dates the rows' end when a stale account hides the totals", () => {
  const account = (id: string, updatedAt: string): Account => ({
    id,
    source: "plaid",
    externalId: id,
    name: id,
    institution: id,
    type: "investment",
    subtype: "brokerage",
    balanceCents: 100,
    updatedAt,
  });
  const data = {
    asOf: "2030-06-24",
    accounts: [{ accountId: "fresh", marketChangeCents: 100 }],
    availability: { flows: true },
  } as never;
  const accounts = [account("fresh", "2030-06-30"), account("stale", "2030-01-01")];
  const figures = sectionFigures(data, accounts, "2030-06-30", (a) => a.updatedAt);
  expect([figures.trusted, figures.end]).toEqual([false, "to Jun 24"]);
});
