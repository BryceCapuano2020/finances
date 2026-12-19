import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test("an own-account transfer named only by counterparty stays out of Review", async ({ page }) => {
  const snapshot = demoSnapshot();
  const [a, b] = snapshot.accounts;
  if (!a || !b) throw new Error("demo needs two accounts");
  const base = { notes: "", pending: false, reviewed: false, categoryId: null, rawDescription: "" };
  snapshot.accounts = [
    { ...a, id: "own-a", name: "Alpha", mask: "1001" },
    { ...b, id: "own-b", name: "Beta", mask: "1002" },
  ];
  snapshot.transferPairs = [];
  snapshot.transactions = [
    {
      ...base,
      id: "t-out",
      accountId: "own-a",
      date: "2026-12-05",
      amountCents: -25000,
      merchant: "Move money out",
      counterparty: "Beta",
    },
    {
      ...base,
      id: "t-in",
      accountId: "own-b",
      date: "2026-12-05",
      amountCents: 25000,
      merchant: "Move money in",
      counterparty: "Alpha",
    },
    {
      ...base,
      id: "ok-1",
      accountId: "own-a",
      date: "2026-12-07",
      amountCents: -4321,
      merchant: "Corner Grocer",
    },
  ];
  await openLive(page, "/review", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot) }),
  });
  const card = page.locator(".rv-card").first();
  await expect(card).toContainText("Corner Grocer");
  await expect(page.locator(".rv")).not.toContainText("Move money");
});
