import { expect, test } from "@playwright/test";
import { DEMO_TODAY } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const sync = (source: string, finishedAt: string, counts: Record<string, number>) => ({
  source,
  startedAt: finishedAt,
  finishedAt,
  ok: true,
  counts,
});

test("the pill ages from the plaid sync, ignores a fresher Monarch import and ticks while open", async ({
  page,
}) => {
  await openLive(page, "/spending", {
    "GET /api/sync-status": respond(200, {
      plaid: sync("plaid", `${DEMO_TODAY}T08:00:00Z`, { transactions: 5 }),
      monarch: sync("monarch", `${DEMO_TODAY}T11:30:00Z`, { transactions: 0 }),
    }),
  });
  const pill = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
    name: /Last sync/,
  });
  await expect(pill).toHaveText("4h");
  await page.clock.fastForward(60 * 60_000);
  await expect(pill).toHaveText("5h");
});

test("the pill shows no age when no bank is linked", async ({ page }) => {
  await openLive(page, "/spending", {
    "GET /api/plaid/items": respond(200, { items: [] }),
    "GET /api/sync-status": respond(200, {
      plaid: sync("plaid", `${DEMO_TODAY}T11:30:00Z`, { transactions: 5 }),
      monarch: sync("monarch", `${DEMO_TODAY}T11:50:00Z`, { transactions: 5 }),
    }),
  });
  const pill = page.getByRole("link", { name: "No linked sources" });
  await expect(pill).toHaveText("none");
  await expect(pill).not.toHaveClass(/stale/);
});
