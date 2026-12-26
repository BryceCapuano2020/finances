import { DEMO_TODAY, historyStart, windowed } from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

// The saved filter chips load after the rows and push them down. WebKit does not anchor the
// scroll, so a click aimed before they arrive misses its row.
const clickRow = async (page: Page, id: string) => {
  await expect(page.getByRole("button", { name: "Big charges", exact: true })).toBeVisible();
  await page.locator(`.tx-block[data-tx-id="${id}"] .tx-main`).click();
};

test("the year is read again when a row is dated before it", async ({ page }) => {
  const base = demoSnapshot();
  const row = base.transactions.find((t) => t.amountCents < 0 && !t.pending && !t.splits);
  if (!row) throw new Error("demo has no posted charge");
  const old = { ...row, id: "old", date: "2020-02-01" };
  const full = { ...base, transactions: [...base.transactions, old] };
  const snapshot = windowed(full as never, "2026-01-01");
  await openLive(page, `/spending/transactions?tx=${row.id}`, {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${row.id}`]: (r: Route) => r.fulfill({ json: {} }),
  });
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: /^Date / }).click();
  const reread = page.waitForRequest((r) => r.url().includes("/api/snapshot"));
  await drawer.locator('input[type="date"]').fill("2025-06-10");
  await drawer.locator('input[type="date"]').press("Enter");
  expect((await reread).method()).toBe("GET");
});

test("an edit saved during a read that fails is still read", async ({ page }) => {
  const base = demoSnapshot();
  const picked = base.transactions.filter((t) => t.amountCents < 0 && !t.pending && !t.splits);
  const [first, second] = picked;
  if (!first || !second) throw new Error("demo has too few posted charges");
  const old = { ...first, id: "old", date: "2020-02-01" };
  const full = { ...base, transactions: [...base.transactions, old] };
  const snapshot = windowed(full as never, "2026-01-01");
  let reads = 0;
  let fail = () => {};
  const held = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": async (r) => {
      const yearRead = r
        .request()
        .url()
        .includes(`from=${historyStart(DEMO_TODAY)}&`);
      if (!yearRead) return r.fulfill({ json: snapshot });
      reads += 1;
      if (reads !== 2) return r.fulfill({ json: snapshot });
      await held;
      await r.fulfill({ status: 500, json: {} });
    },
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
  });
  await page.locator(".tx-block").first().waitFor();
  const drawn = await page
    .locator(".tx-block")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-tx-id")));
  const [one, two] = picked.filter((t) => drawn.includes(t.id));
  if (!one || !two) throw new Error("the list draws too few posted charges");
  const redate = async (id: string, date: string) => {
    await clickRow(page, id);
    const drawer = page.locator(".drawer:not(.leaving)");
    await drawer.getByRole("button", { name: /^Date / }).click();
    const sent = page.waitForResponse((r) => r.request().method() === "PATCH");
    await drawer.locator('input[type="date"]').fill(date);
    await drawer.locator('input[type="date"]').press("Enter");
    await sent;
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  };
  await redate(one.id, "2025-06-10");
  await expect.poll(() => reads).toBe(2);
  await redate(two.id, "2025-06-11");
  fail();
  await expect.poll(() => reads).toBe(3);
});

for (const tied of [true, false]) {
  test(`linking a payback ${tied ? "reads the year again for a tied row" : "needs no read otherwise"}`, async ({
    page,
  }) => {
    const base = demoSnapshot();
    const inflow = base.transactions.find((t) => t.id === "t-sam");
    if (!inflow) throw new Error("demo has no posted inflow");
    const links = base.paybackLinks?.filter((l) => l.paybackId !== inflow.id) ?? [];
    const older = {
      before: "2020-01-01",
      firstDate: "2019-01-01",
      totals: [],
      ...(tied ? { tied: [inflow.id] } : {}),
    };
    const snapshot = { ...base, paybackLinks: links, older };
    let reads = 0;
    await openLive(page, `/spending/transactions?tx=${inflow.id}`, {
      "GET /api/snapshot": (r) => {
        reads += 1;
        return r.fulfill({ json: snapshot });
      },
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
      "POST /api/payback-links": (r: Route) =>
        r.fulfill({
          json: {
            id: "l1",
            chargeId: r.request().postDataJSON().chargeId,
            paybackId: inflow.id,
            confirmed: true,
          },
        }),
    });
    const drawer = page.locator(".drawer");
    await drawer.getByRole("button", { name: /^Payback/ }).click();
    const opened = reads;
    await page.locator(".menu-popover .menu-option").nth(1).click();
    await expect(page.getByText("Payback linked")).toBeVisible();
    if (tied) await expect.poll(() => reads).toBe(opened + 1);
    else {
      await page.waitForLoadState("networkidle");
      expect(reads).toBe(opened);
    }
  });
}

const tiedYear = () => {
  const base = demoSnapshot();
  const older = {
    before: "2020-01-01",
    firstDate: "2019-01-01",
    totals: [],
    tied: base.transactions.map((t) => t.id),
  };
  return { ...base, older };
};

const runPalette = async (page: Page, text: string) => {
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await expect(page.locator(".palette-list .menu-option").first()).toBeVisible();
  await input.press("Enter");
};

test("a palette refile of tied rows is read again once it is saved", async ({ page }) => {
  const snapshot = tiedYear();
  const order: string[] = [];
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => {
      order.push("read");
      return r.fulfill({ json: snapshot });
    },
    "PATCH /api/transactions": async (r) => {
      await held;
      order.push("saved");
      await r.fulfill({ json: { changeId: "c1", skipped: [] } });
    },
  });
  await runPalette(page, "recategorize corner market to restaurants");
  await page.waitForLoadState("domcontentloaded");
  const opened = order.length;
  answer();
  await expect.poll(() => order.slice(opened)).toEqual(["saved", "read"]);
});

const gate = () => {
  let open = () => {};
  const passed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, passed };
};

const otherRow = () => {
  const row = demoSnapshot().transactions.find(
    (t) => t.merchant !== "Corner Market" && t.amountCents < 0 && !t.pending && !t.splits,
  );
  if (!row) throw new Error("demo has no other posted charge");
  return row;
};

const redateInPanel = async (page: Page, id: string) => {
  await clickRow(page, id);
  const drawer = page.locator(".drawer:not(.leaving)");
  await drawer.getByRole("button", { name: /^Date / }).click();
  const sent = page.waitForResponse((r) => r.url().endsWith(`/api/transactions/${id}`));
  await drawer.locator('input[type="date"]').fill("2025-06-10");
  await drawer.locator('input[type="date"]').press("Enter");
  await sent;
};

test("another edit does not read over an unsaved palette refile", async ({ page }) => {
  const snapshot = tiedYear();
  const row = otherRow();
  const order: string[] = [];
  const answer = gate();
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => {
      order.push("read");
      return r.fulfill({ json: snapshot });
    },
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${row.id}`]: (r) => r.fulfill({ json: {} }),
    "PATCH /api/transactions": async (r) => {
      await answer.passed;
      order.push("saved");
      await r.fulfill({ json: { changeId: "c1", skipped: [] } });
    },
  });
  await runPalette(page, "recategorize corner market to restaurants");
  const opened = order.length;
  await redateInPanel(page, row.id);
  answer.open();
  await expect.poll(() => order.slice(opened)).toEqual(["saved", "read"]);
});

test("a merge stays on screen through a read made before it is saved", async ({ page }) => {
  const snapshot = tiedYear();
  const row = otherRow();
  let reads = 0;
  const answer = gate();
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill({ json: snapshot });
    },
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${row.id}`]: (r) => r.fulfill({ json: {} }),
    "POST /api/categories/restaurants/merge": async (r) => {
      await answer.passed;
      await r.fulfill({ json: {} });
    },
  });
  await runPalette(page, "merge restaurants into groceries");
  const opened = reads;
  await redateInPanel(page, row.id);
  await expect.poll(() => reads).toBeGreaterThan(opened);
  await page.keyboard.press("Escape");
  await runPalette(page, "categories");
  await expect(page.locator("main")).toContainText("Groceries");
  await expect(page.locator("main").getByText("Restaurants")).toHaveCount(0);
  answer.open();
});

test("a failed save is put back while a merge waits to be sent", async ({ page }) => {
  await openLive(page, "/wealth", {
    "PATCH /api/preferences": respond(500, { error: "Could not save" }),
    "POST /api/categories/restaurants/merge": (r) => r.fulfill({ json: {} }),
  });
  await runPalette(page, "merge restaurants into groceries");
  const toggle = page.getByRole("switch", { name: /Include accounts before they connected/ });
  await toggle.setChecked(false, { force: true });
  await expect(toggle).toBeChecked({ timeout: 3_000 });
});

test("undoing a merge reads again", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill({ json: demoSnapshot() });
    },
  });
  await page.locator("main h1").waitFor();
  await runPalette(page, "merge restaurants into groceries");
  const opened = reads;
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => reads).toBe(opened + 1);
});

test("a read sent before a merge was saved does not bring the merged category back", async ({
  page,
}) => {
  let reads = 0;
  const answer = gate();
  await openLive(page, "/wealth", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2) await answer.passed;
      await r.fulfill({ json: demoSnapshot() });
    },
    "PATCH /api/preferences": respond(500, { error: "Could not save" }),
    "POST /api/categories/restaurants/merge": (r) => r.fulfill({ json: {} }),
  });
  await runPalette(page, "merge restaurants into groceries");
  const toggle = page.getByRole("switch", { name: /Include accounts before they connected/ });
  await toggle.setChecked(false, { force: true });
  await expect.poll(() => reads).toBe(2);
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/categories/restaurants/merge"));
  await page.clock.runFor(12_000);
  await saved;
  const read = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  answer.open();
  await read;
  await runPalette(page, "categories");
  await expect(page.locator("main")).toContainText("Groceries");
  await expect(page.locator("main").getByText("Restaurants")).toHaveCount(0);
});

test("a failed refile is reported before the read that follows it", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 1) await r.fulfill({ json: demoSnapshot() });
    },
    "PATCH /api/transactions": respond(500, { error: "Could not move" }),
  });
  await runPalette(page, "recategorize corner market to restaurants");
  await expect(page.getByText("Could not move")).toBeVisible({ timeout: 3_000 });
});

test("two failed saves are both put back when their reads overlap", async ({ page }) => {
  const reads: ReturnType<typeof gate>[] = [gate(), gate()];
  const answers: number[] = [500, 200, 500];
  let count = 0;
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": async (r) => {
      const at = count++ - 1;
      if (at < 0) return r.fulfill({ json: demoSnapshot() });
      await reads[at]?.passed;
      await r.fulfill({ status: answers[at] ?? 500, json: demoSnapshot() });
    },
    "PATCH /api/categories/restaurants": respond(500, { error: "No" }),
    "PATCH /api/categories/groceries": respond(500, { error: "No" }),
  });
  await runPalette(page, "hide restaurants");
  await expect.poll(() => count).toBe(2);
  await runPalette(page, "hide groceries");
  await expect.poll(() => count).toBe(3);
  reads[0]?.open();
  await page.waitForLoadState("domcontentloaded");
  reads[1]?.open();
  await expect(page.locator("main").getByText("Hidden", { exact: true })).toHaveCount(0);
});

test("a saved refile stays when the read after it fails", async ({ page }) => {
  const snapshot = tiedYear();
  let reads = 0;
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: snapshot } : { status: 500, json: {} });
    },
    "PATCH /api/transactions": (r) => r.fulfill({ json: { changeId: "c1", skipped: [] } }),
  });
  await runPalette(page, "recategorize corner market to restaurants");
  await expect.poll(() => reads).toBeGreaterThan(1);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible();
});

test("a save made while a refile is read back is read too", async ({ page }) => {
  const snapshot = tiedYear();
  let reads = 0;
  const answer = gate();
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2) await answer.passed;
      await r.fulfill({ json: snapshot });
    },
    "PATCH /api/transactions": (r) => r.fulfill({ json: { changeId: "c1", skipped: [] } }),
    "PATCH /api/categories/restaurants": (r) => r.fulfill({ json: {} }),
  });
  await runPalette(page, "recategorize corner market to restaurants");
  await expect.poll(() => reads).toBe(2);
  const hidden = page.waitForResponse((r) => r.url().endsWith("/api/categories/restaurants"));
  await runPalette(page, "hide restaurants");
  await hidden;
  answer.open();
  await expect.poll(() => reads).toBe(3);
});

test("a date change inside the loaded year reads it again", async ({ page }) => {
  const older = { before: "2020-01-01", firstDate: "2019-01-01", totals: [] };
  const snapshot = { ...demoSnapshot(), older };
  const row = otherRow();
  let reads = 0;
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill({ json: snapshot });
    },
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${row.id}`]: (r) => r.fulfill({ json: {} }),
  });
  await page.locator("main h1").waitFor();
  const opened = reads;
  await redateInPanel(page, row.id);
  await expect.poll(() => reads).toBe(opened + 1);
});
