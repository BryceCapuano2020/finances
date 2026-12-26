import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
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

test("an added row shows in the live list, and Undo takes it out", async ({ page }) => {
  const rows = demoSnapshot().transactions;
  let list = rows;
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => respond(200, list)(r),
    "POST /api/transactions": async (r) => {
      list = [{ ...rows[0], id: r.request().postDataJSON().id, merchant: "Corner Stall" }, ...rows];
      await respond(200, { changeId: "c1" })(r);
    },
    "POST /api/changes/c1/undo": async (r) => {
      list = rows;
      await respond(200)(r);
    },
  });
  const added = page.getByRole("main").getByText("Corner Stall", { exact: true });
  await submit(page, "Corner Stall");
  await expect(added).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(added).toHaveCount(0);
});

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

test("a balance that fails after the panel closed says so and offers it again", async ({
  page,
}) => {
  let posts = 0;
  const snapshot = demoSnapshot();
  snapshot.accounts.push({
    id: "hand:wallet",
    source: "manual",
    externalId: "hand:wallet",
    name: "Wallet",
    institution: "Manual",
    type: "cash",
    subtype: "cash",
    balanceCents: 1_000,
    updatedAt: `${snapshot.asOf}T00:00:00Z`,
    openedOn: snapshot.asOf,
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLive(page, "/wealth", {
    "GET /api/snapshot": respond(200, snapshot),
    "POST /api/accounts/hand:wallet/balance": async (r) => {
      posts += 1;
      await later(800);
      return respond(posts === 1 ? 500 : 200, { changeId: "c1" })(r);
    },
  });
  await page.getByText("Wallet", { exact: true }).last().click();
  await page.getByRole("button", { name: "Set balance" }).click();
  await page.getByLabel("Balance now").fill("32");
  await page.getByRole("button", { name: "Save" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Balance not set")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Set the balance")).toBeVisible();
  expect(posts).toBe(2);
});
