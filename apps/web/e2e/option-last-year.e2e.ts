import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const toggle = (page: Page) => page.getByRole("switch", { name: "Compare with last year" });
const flip = (page: Page) =>
  page.locator("label.switch", { hasText: "Compare with last year" }).click();

const withLastYear = () => {
  const snapshot = demoSnapshot();
  const year = Number(snapshot.asOf.slice(0, 4));
  const older = snapshot.transactions
    .filter((t) => t.date.startsWith(`${year}-`))
    .map((t) => ({ ...t, id: `${t.id}-before`, date: `${year - 1}${t.date.slice(4)}` }));
  return {
    ...snapshot,
    transactions: [...snapshot.transactions, ...older],
  };
};

test("comparing with last year is off until switched on, and switches the month chart", async ({
  page,
}) => {
  let saved = "usual";
  await openLive(page, "/settings/display", {
    "GET /api/snapshot": respond(200, withLastYear()),
    "PATCH /api/preferences": async (r) => {
      saved = r.request().postDataJSON().compareTo;
      await respond(200, {})(r);
    },
  });
  await expect(toggle(page)).not.toBeChecked();
  await flip(page);
  await expect(toggle(page)).toBeChecked();
  await expect(page.getByText("Compare with last year on", { exact: true })).toBeVisible();
  expect(saved).toBe("lastYear");

  await goTo(page, "/spending");
  await expect(page.locator(".spend-end").first()).toHaveText(/^Dec 2025/);
  await page.getByRole("button", { name: "Customize" }).click();
  await expect(page.getByRole("radio", { name: "Same month last year" })).toBeChecked();
});

test("comparing with last year says when a year is not there", async ({ page }) => {
  const short = demoSnapshot();
  const { older: _older, ...rest } = short;
  const recent = rest.transactions.filter((t) => t.date >= `${short.asOf.slice(0, 4)}-10-01`);
  const reads: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/snapshot")) reads.push(r.url());
  });
  await openLive(page, "/settings/display", {
    "GET /api/snapshot": respond(200, { ...rest, transactions: recent }),
  });
  await expect(page.getByText("Not available")).toBeVisible();
  await expect(toggle(page)).toBeDisabled();
  await page.waitForLoadState("networkidle");
  expect(reads).toHaveLength(1);
});

test("the demo never asks the server for more history", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/")) asked.push(r.url());
  });
  await openDemo(page, "/settings/display");
  await expect(toggle(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
});
