import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ viewport: { width: 1280, height: 900 } });

const search = async (page: Page) => {
  await page.getByRole("heading", { name: "Transactions" }).waitFor();
  await page.getByRole("searchbox", { name: "Search" }).fill("coffee");
};

test("saving the same filter name twice in flight posts once", async ({ page }) => {
  const posts: string[] = [];
  await openLive(page, "/spending/transactions", {
    "POST /api/saved-filters": async (r) => {
      posts.push(r.request().postData() ?? "");
      await new Promise((res) => setTimeout(res, 800));
      await r.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "f1", name: "Coffee zzz", query: { search: "coffee" } }),
      });
    },
  });
  await search(page);
  await page.getByRole("button", { name: "Save filter", exact: true }).click();
  const name = page.getByRole("textbox", { name: "Filter name" });
  await name.fill("Coffee zzz");
  await page.keyboard.press("Enter");
  const reopen = page.getByRole("button", { name: "Save filter", exact: true });
  if (await reopen.isVisible()) {
    await reopen.click();
    await page.getByRole("textbox", { name: "Filter name" }).fill("Coffee zzz");
  }
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1200);
  expect(posts).toHaveLength(1);
  await expect(page.getByRole("textbox", { name: "Filter name" })).toHaveCount(0);
});

test("a failed save keeps the typed name", async ({ page }) => {
  await openLive(page, "/spending/transactions", {
    "POST /api/saved-filters": respond(500),
  });
  await search(page);
  await page.getByRole("button", { name: "Save filter", exact: true }).click();
  await page.getByRole("textbox", { name: "Filter name" }).fill("Coffee run");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("That did not save");
  await expect(page.getByRole("textbox", { name: "Filter name" })).toHaveValue("Coffee run");
});

test("a duplicate filter name shows a visible label", async ({ page }) => {
  await openLive(page, "/spending/transactions?dir=out");
  await page.getByRole("button", { name: "Save filter", exact: true }).click();
  const name = page.getByRole("textbox", { name: "Filter name" });
  await name.fill("big CHARGES");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Name taken")).toBeVisible();
  const id = await name.getAttribute("aria-describedby");
  await expect(page.locator(`#${id}`)).toHaveText("Name taken");
});

test("Enter twice on a new rule tag posts one tag", async ({ page }) => {
  let posts = 0;
  await openLive(page, "/settings/rules", {
    "POST /api/tags": async (r) => {
      posts += 1;
      await new Promise((res) => setTimeout(res, 600));
      await r.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "tag-new", name: "Hunt tag" }),
      });
    },
  });
  await page.locator("[data-rule]").first().locator(".rule-when").click();
  const editor = page.getByRole("complementary", { name: "Edit rule" });
  await pick(editor, "Add action", "Tags");
  const input = editor.getByLabel("New tag");
  await input.fill("Hunt tag");
  await input.press("Enter");
  await input.press("Enter");
  await expect(editor.getByRole("button", { name: "Remove tag Hunt tag" }).first()).toBeVisible();
  await page.waitForTimeout(800);
  expect(posts).toBe(1);
});

test("a saved filter chip adds its conditions and toggles off only those", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const box = page.getByRole("searchbox", { name: "Search" });
  await box.fill("Harbor");
  const review = page.getByRole("button", { name: "To review", exact: true });
  await review.click();
  const chip = page.getByRole("button", { name: "Big charges", exact: true });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(box).toHaveValue("Harbor");
  await expect(review).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/q=Harbor/);
  await expect(page).toHaveURL(/min=10000/);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(box).toHaveValue("Harbor");
  await expect(page).toHaveURL(/q=Harbor/);
  await expect(page).toHaveURL(/review=1/);
  await expect(review).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/min=/);
  await expect(page).not.toHaveURL(/dir=/);
});
