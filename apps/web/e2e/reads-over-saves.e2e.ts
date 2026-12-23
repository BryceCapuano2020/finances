import { expect, type Page, test } from "@playwright/test";
import { demoSavedFilters, demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const runPalette = async (page: Page, text: string) => {
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await expect(page.locator(".palette-list .menu-option").first()).toBeVisible();
  await input.press("Enter");
};

const gate = () => {
  let open = () => {};
  const passed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, passed };
};

const toggle = (page: Page) =>
  page.getByRole("switch", { name: /Include accounts before they connected/ });

test("a refresh does not take a save in flight off the screen", async ({ page }) => {
  let reads = 0;
  const read = gate();
  const save = gate();
  await openLive(page, "/wealth", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2) await read.passed;
      await r.fulfill({ json: demoSnapshot() });
    },
    "PATCH /api/preferences": async (r) => {
      await save.passed;
      await r.fulfill({ json: { preferences: [] } });
    },
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
  });
  await runPalette(page, "merge restaurants into groceries");
  await page.clock.runFor(12_000);
  await expect.poll(() => reads).toBe(2);
  await toggle(page).setChecked(false, { force: true });
  const answered = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  read.open();
  await answered;
  await expect(toggle(page)).not.toBeChecked();
  save.open();
  await expect.poll(() => reads).toBe(3);
});

test("a merge that fails goes back even when the read after it fails", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
  });
  await runPalette(page, "merge restaurants into groceries");
  await expect(page.locator("main").getByText("Restaurants")).toHaveCount(0);
  await page.clock.runFor(12_000);
  await expect(page.locator("main").getByText("Restaurants")).not.toHaveCount(0);
});

test("the list shows the merged category while the merge is unsent", async ({ page }) => {
  const row = demoSnapshot().transactions.find(
    (t) => t.categoryId === "restaurants" && t.merchant !== "Venmo" && !t.splits,
  );
  if (!row) throw new Error("demo has no restaurant charge");
  await openLive(page, "/spending/transactions");
  const line = page.locator(`.tx-block[data-tx-id="${row.id}"]`);
  await expect(line).toContainText("Restaurants");
  await runPalette(page, "merge restaurants into groceries");
  await expect(line).toContainText("Groceries");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(line).toContainText("Restaurants");
});

test("two refused saves whose reads fail both go back", async ({ page }) => {
  let reads = 0;
  const save = gate();
  await openLive(page, "/wealth", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "PATCH /api/preferences": async (r) => {
      await save.passed;
      await r.fulfill({ status: 500, json: {} });
    },
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
  });
  await runPalette(page, "merge restaurants into groceries");
  await toggle(page).setChecked(false, { force: true });
  const merged = page.waitForResponse((r) => r.url().endsWith("/api/categories/restaurants/merge"));
  await page.clock.runFor(12_000);
  await merged;
  save.open();
  await expect(toggle(page)).toBeChecked();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("main").getByText("Restaurants")).not.toHaveCount(0);
});

const redate = async (page: Page, date: string) => {
  const drawer = page.locator(".drawer:not(.leaving)");
  await drawer.getByRole("button", { name: /^Date / }).click();
  await drawer.locator('input[type="date"]').fill(date);
  await drawer.locator('input[type="date"]').press("Enter");
};

// The notice can only follow the answer, so wait for that before looking for it: the time the
// app takes to send the save is not part of what these tests judge.
const redateRefused = async (page: Page, date: string) => {
  const refused = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.status() === 500,
  );
  await redate(page, date);
  await refused;
};

for (const older of [false, true]) {
  test(`a refused date change says so${older ? " with older history" : ""}`, async ({ page }) => {
    const base = demoSnapshot();
    const row = base.transactions.find((t) => t.id === "t-sam");
    if (!row) throw new Error("demo has no payment from Sam");
    const snapshot = older
      ? { ...base, older: { before: "2020-01-01", firstDate: "2019-01-01", totals: [] } }
      : base;
    await openLive(page, `/spending/transactions?tx=${row.id}`, {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
      [`PATCH /api/transactions/${row.id}`]: respond(500, { error: "No" }),
    });
    await redateRefused(page, "2025-06-10");
    await expect(page.getByText("Could not save", { exact: false })).toBeVisible();
  });
}

test("a date change refused after the panel closed still says so", async ({ page }) => {
  const save = gate();
  await openLive(page, "/spending/transactions?tx=t-sam", {
    "PATCH /api/transactions/t-sam": async (r) => {
      await save.passed;
      await r.fulfill({ status: 500, json: {} });
    },
  });
  await redate(page, "2025-06-10");
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(page.locator(".drawer")).toHaveCount(0);
  save.open();
  await expect(page.getByText("Could not save", { exact: false })).toBeVisible();
});

test("a refused date change does not wait for the read after it", async ({ page }) => {
  let reads = 0;
  let readGivenUp = false;
  page.on("requestfailed", (r) => {
    if (r.url().includes("/api/snapshot")) readGivenUp = true;
  });
  await openLive(page, "/spending/transactions?tx=t-sam", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 1) await r.fulfill({ json: demoSnapshot() });
    },
    "PATCH /api/transactions/t-sam": respond(500, { error: "No" }),
  });
  await redateRefused(page, "2025-06-10");
  await expect(page.getByText("Could not save", { exact: false })).toBeVisible();
  // The second read never answers. The app gives a request up in the end, so a notice that had
  // waited for the read could only show after that.
  await expect.poll(() => reads).toBe(2);
  expect(readGivenUp).toBe(false);
});

test("a merge refused while another read starts still goes back", async ({ page }) => {
  let reads = 0;
  let refused = 0;
  const first = gate();
  const second = gate();
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 1) return r.fulfill({ json: demoSnapshot() });
      if (reads === 2) {
        await first.passed;
        return r.fulfill({ json: demoSnapshot() });
      }
      if (reads === 3) await second.passed;
      return r.fulfill({ status: 500, json: {} });
    },
    "POST /api/categories/restaurants/merge": async (r) => {
      refused += 1;
      await r.fulfill({ status: 500, json: {} });
    },
    "POST /api/categories/shopping/merge": async (r) => {
      refused += 1;
      await r.fulfill({ status: 500, json: {} });
    },
  });
  await runPalette(page, "merge restaurants into groceries");
  await runPalette(page, "merge shopping into groceries");
  await page.clock.runFor(12_000);
  await expect.poll(() => refused).toBe(2);
  await page.clock.runFor(1_000);
  const answered = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  first.open();
  await answered;
  await page.clock.runFor(1_000);
  second.open();
  await expect(page.locator("main").getByText("Restaurants")).not.toHaveCount(0);
  await expect(page.locator("main").getByText("Shopping")).not.toHaveCount(0);
});

test("a refused rule move keeps the order the next accepted move sent", async ({ page }) => {
  let reads = 0;
  const first = gate();
  const sent: string[][] = [];
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "PUT /api/rules/order": async (r) => {
      sent.push(r.request().postDataJSON().ids);
      if (sent.length > 1) return r.fulfill({ json: {} });
      await first.passed;
      return r.fulfill({ status: 500, json: {} });
    },
  });
  const ids = () =>
    page
      .locator("[data-rule]")
      .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-rule")));
  await expect(page.locator("[data-rule]").first()).toBeVisible();
  const [a, , c] = await ids();
  const press = (id: string | null | undefined) =>
    page.locator(`[data-rule="${id}"] .rule-handle`).press("ArrowDown");
  await press(a);
  await expect.poll(async () => (await ids())[1]).toBe(a);
  await press(c);
  await expect.poll(async () => (await ids())[3]).toBe(c);
  first.open();
  await expect.poll(() => sent.length).toBe(2);
  await page.clock.runFor(2_000);
  await expect.poll(async () => (await ids()).slice(0, 4)).toEqual(sent[1]?.slice(0, 4));
});

test("a refused bank removal puts the bank back and says so when reads fail", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/settings/connections", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "GET /api/plaid/items": (r) =>
      r.fulfill({
        json: { items: [{ itemId: "bank1", institutionName: "Example Bank", status: "ok" }] },
      }),
    "DELETE /api/plaid/items/bank1": respond(500, { error: "Removal refused" }),
  });
  const bank = page.getByRole("button", { name: "Accounts, Example Bank" });
  await bank.click();
  await page.getByRole("button", { name: "Remove bank" }).click();
  await expect(bank).toHaveCount(0);
  await page.clock.runFor(12_000);
  await expect(page.getByText("Removal refused")).toBeVisible();
  await expect(bank).toBeVisible();
});

test("a refused rename does not come back after hiding the category", async ({ page }) => {
  let reads = 0;
  const rename = gate();
  let hidden = false;
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "PATCH /api/categories/restaurants": async (r) => {
      if (r.request().postDataJSON().disabled === true) {
        hidden = true;
        return r.fulfill({ json: {} });
      }
      await rename.passed;
      return r.fulfill({ status: 500, json: {} });
    },
  });
  const main = page.locator("main");
  await main.getByText("Restaurants", { exact: true }).click();
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Dining");
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/categories/restaurants"));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await sent;
  await runPalette(page, "hide dining");
  await expect.poll(() => hidden).toBe(true);
  const refused = page.waitForResponse(
    (r) => r.url().endsWith("/api/categories/restaurants") && r.status() === 500,
  );
  rename.open();
  await refused;
  await expect(main.getByRole("button", { name: "Restaurants", exact: true })).toBeVisible();
});

test("saved filters that arrive during the read after a failed save stay on screen", async ({
  page,
}) => {
  let reads = 0;
  const read = gate();
  const filters = gate();
  await openLive(page, "/wealth", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2) await read.passed;
      await r.fulfill({ json: demoSnapshot() });
    },
    "GET /api/saved-filters": async (r) => {
      await filters.passed;
      await r.fulfill({ json: demoSavedFilters() });
    },
    "PATCH /api/preferences": respond(500),
  });
  await toggle(page).setChecked(false, { force: true });
  await expect.poll(() => reads).toBe(2);
  const arrived = page.waitForResponse((r) => r.url().includes("/api/saved-filters"));
  filters.open();
  await (await arrived).finished();
  await page.evaluate(() => {
    window.location.hash = "#/spending/transactions";
  });
  const chip = page.getByRole("button", { name: "Big charges", exact: true });
  await expect(chip).toBeVisible();
  const answered = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  read.open();
  await (await answered).finished();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  await expect(chip).toBeVisible();
});
