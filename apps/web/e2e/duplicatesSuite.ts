import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const ROUTE = "/settings/connections/duplicates";

const pair = (i: number) => ({
  keepId: `plaid:${i}`,
  removeId: `monarch:${i}`,
  amountCents: -(1_000 + i * 100),
  daysApart: 0,
  carries: ["category", "notes"],
  keep: { date: "2030-11-04", merchant: `Juniper Cafe ${i}` },
  remove: { date: "2030-11-04", merchant: `Juniper Cafe ${i}` },
});

const answer = (count: number) => ({
  totalCents: 0,
  groups: count
    ? [
        {
          accountId: "checking",
          from: "2030-01-01",
          to: "2030-12-01",
          pairs: Array.from({ length: count }, (_, i) => pair(i)),
          tied: [],
        },
      ]
    : [],
});

const rows = (page: Page) => page.locator(".dup-row");
const mergeButton = (page: Page) => page.getByRole("button", { name: /^Merge \d+$/ });
const boxes = (page: Page) => page.locator(".dup-row input");

const fits = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const clipped = [...document.querySelectorAll<HTMLElement>(".dup *, .dup-entry *")].filter(
      (el) =>
        !el.closest(".sr") &&
        !el.classList.contains("sr") &&
        (el.getBoundingClientRect().right > width + 0.5 ||
          (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)),
    );
    return {
      page: document.documentElement.scrollWidth <= width,
      clipped: clipped.map((el) => `${el.className} ${el.textContent}`),
    };
  });

export const defineDuplicatesTests = (engine: string) => {
  test.describe(`duplicates in ${engine}`, () => {
    test("Connections links to them, and one merge has one Undo", async ({ page }) => {
      await openDemo(page, "/settings/connections");
      const entry = page.locator(".dup-entry");
      await expect(entry.locator(".value").first()).toHaveText("5");
      const total = await entry.locator(".value").nth(1).innerText();
      await entry.getByRole("link", { name: "Review duplicates" }).click();
      await expect(page.locator("main h1")).toHaveText("Duplicates");
      await expect(page.locator(".dup-bar .value").nth(1)).toHaveText(total);
      await expect(rows(page)).toHaveCount(6);
      await expect(
        page.getByRole("region", { name: "Not sure" }).locator("input"),
      ).not.toBeChecked();
      await expect(mergeButton(page)).toHaveText("Merge 5");

      await rows(page).first().click();
      await expect(mergeButton(page)).toHaveText("Merge 4");
      await mergeButton(page).click();
      await expect(page.locator(".toast")).toContainText("Merged 4 duplicates");
      await expect(rows(page)).toHaveCount(2);
      await expect(page.locator(".dup-bar .value").first()).toHaveText("1");

      await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
      await expect(rows(page)).toHaveCount(6);
      await expect(mergeButton(page)).toHaveText("Merge 4");
    });

    test("each row says where the copies differ and what carries", async ({ page }) => {
      await openDemo(page, ROUTE);
      const renamed = rows(page).filter({ hasText: "Pine St Hdwe" });
      await expect(renamed).toContainText("Pine Street Hardware");
      await expect(renamed).toContainText("Bank");
      await expect(renamed).toContainText("Import");
      await expect(renamed).toContainText("Exclude");
      const same = rows(page).filter({ hasText: "Bluebird Coffee" });
      await expect(same.locator(".dup-side")).toHaveCount(1);
      await expect(page.locator("main")).not.toContainText("\u00b7");
    });

    test("works by keyboard", async ({ page }) => {
      await openDemo(page, ROUTE);
      await expect(mergeButton(page)).toHaveText("Merge 5");
      await boxes(page).first().focus();
      await page.keyboard.press("Space");
      await expect(mergeButton(page)).toHaveText("Merge 4");
      await page.keyboard.press("Space");
      await expect(mergeButton(page)).toHaveText("Merge 5");
      await mergeButton(page).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".toast")).toContainText("Merged 5 duplicates");
      await expect(rows(page)).toHaveCount(1);
      await page.keyboard.press("ControlOrMeta+z");
      await expect(rows(page)).toHaveCount(6);
    });

    test("merging every pair leaves an empty screen and no entry", async ({ page }) => {
      await openDemo(page, ROUTE);
      await page.getByRole("region", { name: "Not sure" }).locator("input").check();
      await mergeButton(page).click();
      await expect(page.getByRole("heading", { name: "No duplicates" })).toBeVisible();
      await page.locator(".empty").getByRole("link", { name: "Connections" }).click();
      await expect(page.locator("main h1")).toHaveText("Connections");
      await expect(page.locator(".dup-entry")).toHaveCount(0);
    });

    test("sends exactly the ticked pairs, then undoes the change and names skips", async ({
      page,
    }) => {
      const sent: unknown[] = [];
      let left = 3;
      await openLive(page, ROUTE, {
        "GET /api/duplicates": (r) => r.fulfill({ json: answer(left) }),
        "POST /api/duplicates/merge": (r) => {
          sent.push(r.request().postDataJSON());
          left = 1;
          return r.fulfill({ json: { changeId: "c1" } });
        },
        "POST /api/changes/c1/undo": (r) => {
          sent.push("undo");
          left = 3;
          return r.fulfill({
            json: { skipped: [{ entityId: "plaid:1", label: "Juniper Cafe 1" }] },
          });
        },
      });
      await expect(rows(page)).toHaveCount(3);
      await boxes(page).first().uncheck();
      await mergeButton(page).click();
      await expect(rows(page)).toHaveCount(1);
      expect(sent).toEqual([
        {
          pairs: [
            { keepId: "plaid:1", removeId: "monarch:1" },
            { keepId: "plaid:2", removeId: "monarch:2" },
          ],
        },
      ]);
      await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
      await expect(rows(page)).toHaveCount(3);
      await expect(page.locator(".toast")).toHaveText("Skipped Juniper Cafe 1, changed since");
      expect(sent.at(-1)).toBe("undo");
    });

    test("a stale list says so and loads again", async ({ page }) => {
      let left = 3;
      await openLive(page, ROUTE, {
        "GET /api/duplicates": (r) => r.fulfill({ json: answer(left) }),
        "POST /api/duplicates/merge": (r) => {
          left = 2;
          return respond(409, { error: "These duplicates changed. Load them again." })(r);
        },
      });
      await mergeButton(page).click();
      await expect(page.locator(".toast")).toContainText("These duplicates changed");
      await expect(rows(page)).toHaveCount(2);
      await expect(mergeButton(page)).toHaveText("Merge 2");
    });

    test("names each edit that gives way to the bank row", async ({ page }) => {
      const kept = ["count_as_spending_kept", "split_kept", "notes_kept", "reviewed_kept"];
      const found = answer(1);
      await openLive(page, ROUTE, {
        "GET /api/duplicates": (r) =>
          r.fulfill({
            json: {
              ...found,
              groups: [{ ...found.groups[0], pairs: [{ ...pair(0), carries: kept }] }],
            },
          }),
      });
      for (const label of ["Exclude stays", "split stays", "notes stay", "review stays"])
        await expect(rows(page).getByText(`Bank ${label}`, { exact: true })).toBeVisible();
    });

    test("labels a row added by hand", async ({ page }) => {
      const found = answer(1);
      const tied = [{ ...pair(0), byHand: true }];
      await openLive(page, ROUTE, {
        "GET /api/duplicates": (r) =>
          r.fulfill({ json: { ...found, groups: [{ ...found.groups[0], pairs: [], tied }] } }),
      });
      await expect(rows(page).getByText("Added by hand", { exact: true })).toBeVisible();
      await expect(boxes(page)).not.toBeChecked();
    });

    test("a failed load offers Retry, and Connections stays quiet", async ({ page }) => {
      await openLive(page, ROUTE, { "GET /api/duplicates": respond(500, { error: "down" }) });
      await expect(page.getByRole("alert")).toContainText("Can't load");
      await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
      await page.getByRole("link", { name: "Connections", exact: true }).click();
      await expect(page.locator("main h1")).toHaveText("Connections");
      await expect(page.locator(".dup-entry")).toHaveCount(0);
    });

    test("200 pairs list, toggle and keep the button in view", async ({ page }) => {
      await openLive(page, ROUTE, {
        "GET /api/duplicates": (r) => r.fulfill({ json: answer(200) }),
      });
      await expect(rows(page)).toHaveCount(200);
      await expect(mergeButton(page)).toHaveText("Merge 200");
      await boxes(page).last().uncheck();
      await expect(mergeButton(page)).toHaveText("Merge 199");
      await expect(mergeButton(page)).toBeInViewport();
    });

    for (const width of [1440, 390, 320]) {
      test(`nothing is clipped at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openDemo(page, ROUTE);
        await expect(rows(page)).toHaveCount(6);
        expect(await fits(page)).toEqual({ page: true, clipped: [] });
        await openDemo(page, "/settings/connections");
        await expect(page.locator(".dup-entry")).toBeVisible();
        expect(await fits(page)).toEqual({ page: true, clipped: [] });
      });
    }
  });
};
