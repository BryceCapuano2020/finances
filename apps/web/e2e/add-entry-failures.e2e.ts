import { expect, type Page, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sheet = (page: Page) => page.getByRole("dialog", { name: "Add transaction" });

const submit = async (page: Page, merchant: string) => {
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await sheet(page).getByLabel("Amount").fill("4.50");
  await sheet(page).getByLabel("Merchant").fill(merchant);
  await sheet(page).getByRole("button", { name: "Add", exact: true }).click();
};

const openAfter = async (page: Page, statuses: number[]) => {
  const posts: string[] = [];
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLive(page, "/spending/transactions", {
    "POST /api/transactions": async (r) => {
      posts.push(r.request().postData() ?? "");
      await later(800);
      return respond(statuses[posts.length - 1] ?? 200, { changeId: "c1" })(r);
    },
  });
  return posts;
};

test("a save that fails after the sheet closed says so and offers it again", async ({ page }) => {
  const posts = await openAfter(page, [500, 200]);
  await submit(page, "Corner Stall");
  await sheet(page).getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Not added: Corner Stall")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Added Corner Stall")).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(posts[1]).toBe(posts[0]);
});

test("a first save that returns late leaves the reopened sheet alone", async ({ page }) => {
  await openAfter(page, [200]);
  await submit(page, "Corner Stall");
  await sheet(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await sheet(page).getByLabel("Merchant").fill("Night Market");
  await expect(page.getByText("Added Corner Stall")).toBeVisible();
  await expect(sheet(page).getByLabel("Merchant")).toHaveValue("Night Market");
});
