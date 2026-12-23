import { windowed } from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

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
  const saved = (r: Route) => r.fulfill({ json: {} });
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads !== 2) return r.fulfill({ json: snapshot });
      await held;
      await r.fulfill({ status: 500, json: {} });
    },
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${first.id}`]: saved,
    [`PATCH /api/transactions/${second.id}`]: saved,
  });
  const redate = async (id: string, date: string) => {
    await page.locator(`.tx-block[data-tx-id="${id}"] .tx-main`).click();
    const drawer = page.locator(".drawer:not(.leaving)");
    await drawer.getByRole("button", { name: /^Date / }).click();
    const sent = page.waitForResponse((r) => r.request().method() === "PATCH");
    await drawer.locator('input[type="date"]').fill(date);
    await drawer.locator('input[type="date"]').press("Enter");
    await sent;
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  };
  await redate(first.id, "2025-06-10");
  await expect.poll(() => reads).toBe(2);
  await redate(second.id, "2025-06-11");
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

test("a merge is not read back before it is sent", async ({ page }) => {
  const snapshot = tiedYear();
  let reads = 0;
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill({ json: snapshot });
    },
    "POST /api/categories/restaurants/merge": (r) => r.fulfill({ json: {} }),
  });
  await page.locator("main h1").waitFor();
  const opened = reads;
  await runPalette(page, "merge restaurants into groceries");
  await expect(page.getByText("Merged Restaurants into Groceries")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(reads).toBe(opened);
});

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
  await page.locator(`.tx-block[data-tx-id="${id}"] .tx-main`).click();
  const drawer = page.locator(".drawer:not(.leaving)");
  await drawer.getByRole("button", { name: /^Date / }).click();
  const sent = page.waitForResponse((r) => r.url().endsWith(`/api/transactions/${id}`));
  await drawer.locator('input[type="date"]').fill("2025-06-10");
  await drawer.locator('input[type="date"]').press("Enter");
  await sent;
};

const heldWrites = [
  ["merge", "merge restaurants into groceries", "POST /api/categories/restaurants/merge"],
  ["palette refile", "recategorize corner market to restaurants", "PATCH /api/transactions"],
] as const;

for (const [name, command, write] of heldWrites) {
  test(`another edit does not read over an unsaved ${name}`, async ({ page }) => {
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
      [write]: async (r) => {
        await answer.passed;
        order.push("saved");
        await r.fulfill({ json: { changeId: "c1", skipped: [] } });
      },
    });
    await runPalette(page, command);
    const opened = order.length;
    await redateInPanel(page, row.id);
    await page.clock.runFor(12_000);
    answer.open();
    await expect.poll(() => order.slice(opened)).toEqual(["saved", "read"]);
  });
}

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
