import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const gate = () => {
  let open = () => {};
  const passed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, passed };
};

const palette = async (page: Page, text: string, first: RegExp) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await expect(page.locator(".palette-list .menu-option").first()).toContainText(first);
  await input.press("Enter");
  // The clock is stopped, and the palette needs time to close.
  await page.clock.runFor(500);
  await expect(input).toHaveCount(0);
};

// Every message the toast ever shows, so a notice that flashes by or repeats is counted.
const recordToasts = (page: Page) =>
  page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    let last = "";
    new MutationObserver(() => {
      const text = document.querySelector(".toast:not(.leaving) span")?.textContent ?? "";
      if (text && text !== last) seen.push(text);
      last = text;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

const open = async (page: Page, older: boolean) => {
  const base = demoSnapshot();
  const snapshot = older
    ? {
        ...base,
        older: {
          before: "2020-01-01",
          firstDate: "2019-01-01",
          totals: [],
          tied: base.transactions.map((t) => t.id),
        },
      }
    : base;
  const merge = gate();
  const refile = gate();
  const merges: string[] = [];
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    "POST /api/categories/restaurants/merge": async (r) => {
      merges.push(r.request().url());
      await merge.passed;
      await r.fulfill({ status: 500, json: { error: "Merge refused" } });
    },
    "PATCH /api/transactions": async (r) => {
      await refile.passed;
      await r.fulfill({ json: { changeId: "c1", skipped: [] } });
    },
  });
  await page.locator("main h1").waitFor();
  await recordToasts(page);
  // Stops the clock, so only the test or a new notice can close the merge's Undo window.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  const sent = {
    merge: page.waitForRequest((r) => r.url().endsWith("/api/categories/restaurants/merge")),
    refile: page.waitForRequest((r) => r.method() === "PATCH"),
  };
  await palette(page, "merge restaurants into groceries", /^Merge/);
  await palette(page, "recategorize corner market to shopping", /^Recategorize/);
  await sent.refile;
  const answer = async (name: "merge" | "refile") => {
    const gates = { merge, refile };
    const url = name === "merge" ? "/api/categories/restaurants/merge" : "/api/transactions";
    const done = page.waitForResponse(
      (r) => r.url().endsWith(url) && r.request().method() !== "GET",
    );
    gates[name].open();
    await done;
  };
  return { sentMerge: sent.merge, merges, answer };
};

const named = async (page: Page) => {
  // One second at a time, long enough for every queued notice to take its turn and be seen.
  for (let i = 0; i < 25; i++) await page.clock.runFor(1_000);
  return page.evaluate(() => (window as unknown as { seen: string[] }).seen);
};

const MERGED = "Merged Restaurants into Groceries";
const MOVED = "Moved Corner Market to Shopping";
const REFUSED = "Merge refused";

for (const older of [false, true]) {
  const when = older ? " with older history" : "";

  test(`a merge refused before its refile is answered is named once${when}`, async ({ page }) => {
    const { sentMerge, answer } = await open(page, older);
    await page.clock.runFor(10_500);
    await sentMerge;
    await answer("merge");
    await expect(page.locator(".toast")).toHaveText(REFUSED);
    await answer("refile");
    // The refile's success waits for the refusal to be read instead of replacing it.
    await page.clock.runFor(5_000);
    await expect(page.locator(".toast")).toHaveText(REFUSED);
    expect(await named(page)).toEqual([MERGED, REFUSED, MOVED]);
  });

  test(`a merge refused after its refile is answered is named once${when}`, async ({ page }) => {
    const { sentMerge, answer } = await open(page, older);
    await page.clock.runFor(10_500);
    await sentMerge;
    await answer("refile");
    await expect(page.locator(".toast")).toContainText(MOVED);
    await answer("merge");
    await expect(page.locator(".toast")).toHaveText(REFUSED);
    expect(await named(page)).toEqual([MERGED, MOVED, REFUSED]);
  });

  test(`a merge sent by its refile's notice is named once when refused${when}`, async ({
    page,
  }) => {
    const { sentMerge, merges, answer } = await open(page, older);
    expect(merges).toEqual([]);
    await answer("refile");
    await sentMerge;
    // The merge leaves before "Moved" is drawn, and a refusal replaces a success notice at once.
    await expect(page.locator(".toast")).toContainText(MOVED);
    await answer("merge");
    await expect(page.locator(".toast")).toHaveText(REFUSED);
    expect(await named(page)).toEqual([MERGED, MOVED, REFUSED]);
  });
}
