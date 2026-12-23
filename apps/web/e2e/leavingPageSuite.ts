import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

// Leaving a page aborts its downloads. The old page must not answer that by reloading itself,
// which cancels the navigation. Only WebKit reports the abort, so these also run there.
const opensLive = async (page: Page) => {
  await openLive(page, "/budget");
  await expect(page.locator("main h1")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
};

export const defineLeavingPageTests = (browser: string) => {
  test(`${browser}: leaving a live page that is still loading stays on the new page`, async ({
    page,
  }) => {
    for (let i = 0; i < 10; i++) await opensLive(page);
  });

  // Ten tries at the race, five to a test: each is two full loads, and ten in one test run
  // past its timeout on a loaded machine.
  const leaveDemo = async ({ page }: { page: Page }) => {
    for (let i = 0; i < 5; i++) {
      await openDemo(page, "/budget");
      await opensLive(page);
    }
  };
  const leavingDemo = `${browser}: leaving a demo page that is still loading opens the live app`;
  test(leavingDemo, leaveDemo);
  test(`${leavingDemo}, again`, leaveDemo);

  test(`${browser}: a download that fails while the page is being left does not reload it`, async ({
    page,
  }) => {
    let documents = 0;
    page.on("request", (r) => {
      if (r.resourceType() === "document") documents += 1;
    });
    let fail = () => {};
    const failing = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route(/\/assets\/Rules-[^/]+\.js$/, async (route) => {
      await failing;
      await route.abort();
    });
    await openLive(page, "/budget");
    await expect(page.locator("main h1")).toBeVisible();

    await page.evaluate(() => {
      window.location.hash = "#/settings/rules";
      window.dispatchEvent(new Event("beforeunload"));
    });
    fail();

    await expect(page.getByRole("alert")).toContainText("Something broke");
    await page.waitForLoadState("networkidle");
    expect(documents).toBe(1);
    expect(await page.evaluate(() => sessionStorage.getItem("finances-reloaded"))).toBeNull();
  });
};
