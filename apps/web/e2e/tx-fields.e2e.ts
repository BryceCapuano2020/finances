import { expect, type Page, type Request, type Route, test } from "@playwright/test";
import { DEMO_TODAY, demoSnapshot } from "../src/fixtures.ts";
import { openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

test.use({ timezoneId: "UTC" });

const writes = (page: Page) => {
  const sent: { method: string; path: string; body: unknown }[] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "GET" || !r.url().includes("/api/")) return;
    sent.push({ method: r.method(), path: new URL(r.url()).pathname, body: r.postDataJSON() });
  });
  return sent;
};

// The saved filter chips load after the rows and push them down. WebKit does not anchor the
// scroll, so a click aimed before they arrive misses its row.
const openList = async (page: Page, overrides?: Parameters<typeof openLive>[2]) => {
  await openLive(page, "/spending/transactions", overrides);
  await expect(page.getByRole("button", { name: "Big charges", exact: true })).toBeVisible();
  // Headless WebKit can send the mouseup of a click to a day box that skips rendering, not to
  // the row in it, right after scrolling there. The drawer then never opens. Nothing here tests
  // skipped rendering, so every box is drawn.
  await page.addStyleTag({ content: ".day-rows { content-visibility: visible !important; }" });
};

const openRow = async (page: Page, text?: string) => {
  await openList(page);
  const rows = page.locator(".tx-block");
  const row = text ? rows.filter({ hasText: text }).first() : rows.first();
  await row.locator("[data-tx-open]").click();
  await page.locator(".drawer").waitFor();
  return page.locator(".drawer");
};

test("renaming a merchant offers every row from it as one change", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page, "Ironworks Gym");
  const merchant = drawer.getByLabel("Merchant");
  await expect(merchant).toHaveValue("Ironworks Gym");
  await merchant.fill("Ironworks");
  await merchant.press("Enter");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ merchant: "Ironworks" });
  await drawer.locator("[data-rename-all]").click();
  await expect
    .poll(() => sent.find((s) => s.method === "PATCH" && s.path === "/api/transactions")?.body)
    .toMatchObject({ set: { merchant: "Ironworks" } });
  await scrollListToEnd(page);
  await expect(page.locator(".tx-block", { hasText: "Ironworks Gym" })).toHaveCount(0);
  await page.evaluate(() => {
    window.location.hash = "#/spending/merchant/Ironworks%20Gym";
  });
  await expect(page.locator("main h1")).toHaveText("Ironworks");
});

test("a cleared or future date keeps the old date", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page);
  const shown = drawer.getByRole("button", { name: /^Date/ });
  const before = await shown.innerText();
  await shown.click();
  const date = drawer.getByLabel("Date");
  await expect(date).toHaveAttribute("max", DEMO_TODAY);
  await date.fill("");
  await date.press("Enter");
  await expect(drawer.getByRole("button", { name: /^Date/ })).toHaveText(before);
  await drawer.getByRole("button", { name: /^Date/ }).click();
  await drawer.getByLabel("Date").fill("2027-06-01");
  await drawer.getByLabel("Date").press("Enter");
  await expect(drawer.getByRole("button", { name: /^Date/ })).toHaveText(before);
  expect(sent.filter((s) => JSON.stringify(s.body).includes("date"))).toEqual([]);
});

test("a renamed row keeps its rule and its recurring stream", async ({ page }) => {
  const drawer = await openRow(page, "Ironworks Gym");
  await expect(drawer.locator("[data-rule-source]")).toBeVisible();
  const merchant = drawer.getByLabel("Merchant");
  await merchant.fill("Ironworks");
  await merchant.press("Enter");
  await expect(drawer.locator("h2")).toContainText("Ironworks");
  await expect(drawer.getByRole("button", { name: "Recurring" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(drawer.locator("[data-rule-source]")).toBeVisible();
});

test("a row the server reads as renamed still shows its rule and stream", async ({ page }) => {
  const renamed = demoSnapshot();
  renamed.transactions = renamed.transactions.map((t) =>
    t.merchant === "Ironworks Gym"
      ? { ...t, merchant: "Ironworks", sourceMerchant: t.merchant }
      : t,
  );
  const body = (r: Route, value: unknown) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify(value) });
  await openList(page, {
    "GET /api/snapshot": (r) => body(r, renamed),
    "GET /api/transactions": (r) => body(r, renamed.transactions),
  });
  await scrollListToEnd(page);
  await expect(page.locator(".tx-block", { hasText: "Ironworks Gym" })).toHaveCount(0);
  await page
    .locator(".tx-block", { hasText: "Ironworks" })
    .first()
    .locator("[data-tx-open]")
    .click();
  const drawer = page.locator(".drawer");
  await expect(drawer.getByRole("button", { name: "Recurring" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(drawer.locator("[data-rule-source]")).toBeVisible();
});

test("date and hide from reports save from the panel", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page);
  const shown = drawer.getByRole("button", { name: /^Date/ });
  await expect(shown).toHaveText(/\w{3}, \w{3} \d{1,2}, \d{4}/);
  await shown.click();
  const date = drawer.getByLabel("Date");
  await date.fill("2026-11-02");
  await date.press("Enter");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ date: "2026-11-02" });
  await expect(drawer.getByRole("button", { name: /^Date/ })).toHaveText("Mon, Nov 2, 2026");
  const hide = drawer.getByRole("button", { name: "Exclude from reports" });
  await hide.click();
  await expect(hide).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ countAsSpending: false });
  await expect(drawer.getByRole("button", { name: /Goal/ })).toHaveCount(0);
});

test("hiding from reports toasts with Undo", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page);
  await drawer.getByRole("button", { name: "Exclude from reports" }).click();
  const toast = page.locator(".toast");
  await expect(toast).toContainText(/^Excluded /);
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => sent.at(-1)?.body).toEqual({ countAsSpending: true });
});

test("a failed hide drops the Excluded toast and shows the error", async ({ page }) => {
  const drawer = await openRow(page);
  await page.route(
    (url) => url.pathname.startsWith("/api/transactions/"),
    (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 500, body: '{"error":"boom"}' })
        : route.fallback(),
  );
  const hide = drawer.getByRole("button", { name: "Exclude from reports" });
  await hide.click();
  await expect(drawer.getByRole("alert")).toContainText("Not saved. Try again");
  await expect(page.locator(".toast")).toHaveCount(0);
  await expect(hide).toHaveAttribute("aria-pressed", "false");
});

test("Undo while the hide is still saving ends included, also after a reload", async ({ page }) => {
  const drawer = await openRow(page);
  await page.route(
    (url) => url.pathname.startsWith("/api/transactions/"),
    async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return route.fallback();
    },
  );
  const id = await page.locator(".tx-block").first().getAttribute("data-tx-id");
  const hide = drawer.getByRole("button", { name: "Exclude from reports" });
  await hide.click();
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(hide).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByRole("button", { name: "Big charges", exact: true })).toBeVisible();
  await page.locator(`[data-tx-id="${id}"] [data-tx-open]`).click();
  await expect(
    page.locator(".drawer").getByRole("button", { name: "Exclude from reports" }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("recurring turns off a stored bill", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page, "Ironworks Gym");
  const recurring = drawer.getByRole("button", { name: "Recurring" });
  await expect(recurring).toHaveAttribute("aria-pressed", "true");
  await recurring.click();
  await expect(recurring).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(() => sent.at(-1))
    .toEqual({
      method: "POST",
      path: "/api/schedule/decide",
      body: { decisions: [{ id: "r-gym", decision: "dismiss" }] },
    });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the last toggle scrolls clear of the tab bar", async ({ page }) => {
    const drawer = await openRow(page, "Ironworks Gym");
    const recurring = drawer.getByRole("button", { name: "Recurring" });
    await drawer.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() =>
        recurring.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return el.contains(hit);
        }),
      )
      .toBe(true);
    await recurring.click({ trial: true });
  });
});

test("a renamed merchant keeps its logo and page in the category object", async ({ page }) => {
  const renamed = demoSnapshot();
  renamed.transactions = renamed.transactions.map((t) =>
    t.merchant === "Corner Market"
      ? { ...t, merchant: "Corner Grocer", sourceMerchant: t.merchant }
      : t,
  );
  const body = (r: Route, value: unknown) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify(value) });
  await openLive(page, "/spending", {
    "GET /api/snapshot": (r) => body(r, renamed),
    "GET /api/transactions": (r) => body(r, renamed.transactions),
  });
  await page
    .locator('.breakdown li[data-category="Groceries"] [data-open-category]')
    .first()
    .click();
  const panel = page.getByRole("complementary", { name: "Groceries details" });
  const row = panel.locator('[data-merchant-link="Corner Market"]').first();
  await expect(row).toContainText("Corner Grocer");
  await expect(row.locator("img.logo")).toHaveCount(1);
  await expect(panel.locator("[data-merchant-link='Corner Grocer']")).toHaveCount(0);
});

const manualGym = {
  "GET /api/snapshot": (r: Route) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ...demoSnapshot(),
        accounts: demoSnapshot().accounts.map((a) =>
          a.id === "card1" ? { ...a, source: "manual" } : a,
        ),
      }),
    }),
};

test("a split saves lines that sum to the amount and can be removed", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page, "Ironworks Gym");
  await drawer.getByRole("button", { name: "Split", exact: true }).click();
  await drawer.getByLabel("Line 1 amount").fill("100");
  await drawer.getByRole("button", { name: "Line 2 category" }).click();
  await page.locator(".menu-option", { hasText: "Groceries" }).first().click();
  await drawer.getByRole("button", { name: "Save split" }).click();
  await expect
    .poll(() => sent.at(-1))
    .toMatchObject({
      method: "PUT",
      path: expect.stringMatching(/\/split$/),
      body: { lines: [{ amountCents: -10_000 }, { amountCents: -2_995 }] },
    });
  await expect(drawer.locator("[data-split-lines]")).toContainText("Groceries");
  await expect(page.locator(".tx-block.sel")).toContainText("Split");
  await drawer.getByRole("button", { name: "Remove split" }).click();
  await expect.poll(() => sent.at(-1)?.body).toEqual({ lines: [] });
  await expect(drawer.locator("[data-split-lines]")).toHaveCount(0);
});

test("a manual row's amount is editable and a bank row's is not", async ({ page }) => {
  const sent = writes(page);
  await openList(page, manualGym);
  await page
    .locator(".tx-block", { hasText: "Ironworks Gym" })
    .first()
    .locator("[data-tx-open]")
    .click();
  const drawer = page.locator(".drawer");
  const amount = drawer.getByLabel("Amount");
  await amount.fill("140.50");
  await amount.press("Enter");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ amountCents: -14_050 });
  await expect(drawer.locator(".panel-amount")).toContainText("$141");
  await page.keyboard.press("Escape");
  await page
    .locator(".tx-block", { hasText: "Northwind Payroll" })
    .first()
    .locator("[data-tx-open]")
    .click();
  await expect(page.locator(".drawer").getByLabel("Amount")).toHaveCount(0);
});

const refundGym = () => {
  const refunded = demoSnapshot();
  refunded.preferences = {
    ...refunded.preferences,
    showCents: true,
  } as typeof refunded.preferences;
  refunded.transactions = refunded.transactions.map((t) =>
    t.merchant === "Ironworks Gym" ? { ...t, amountCents: 9_000 } : t,
  );
  const body = (r: Route, value: unknown) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify(value) });
  return {
    "GET /api/snapshot": (r: Route) => body(r, refunded),
    "GET /api/transactions": (r: Route) => body(r, refunded.transactions),
  };
};

test("split lines keep cents and the refund sign, and an overshoot reads as over", async ({
  page,
}) => {
  await openList(page, refundGym());
  await page
    .locator(".tx-block", { hasText: "Ironworks Gym" })
    .first()
    .locator("[data-tx-open]")
    .click();
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: "Split", exact: true }).click();
  await drawer.getByLabel("Line 1 amount").fill("90.01");
  await expect(drawer.locator(".split-rest")).toHaveText("$0.01 over");
  await drawer.getByLabel("Line 1 amount").fill("89.99");
  await expect(drawer.locator(".split-rest")).toHaveText("$0.01");
  await drawer.getByRole("button", { name: "Save split" }).click();
  const lines = drawer.locator("[data-split-lines]");
  await expect(lines).toContainText("+$89.99");
  await expect(lines).toContainText("+$0.01");
});

test("the Split control keeps focus when the editor opens", async ({ page }) => {
  const drawer = await openRow(page, "Ironworks Gym");
  const split = drawer.getByRole("button", { name: "Split", exact: true });
  await split.focus();
  await page.keyboard.press("Enter");
  await expect(drawer.locator("[data-split-editor]")).toBeVisible();
  await expect(split).toBeFocused();
});

test("saving and removing a split offer Undo", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page, "Ironworks Gym");
  await drawer.getByRole("button", { name: "Split", exact: true }).click();
  await drawer.getByLabel("Line 1 amount").fill("100");
  await drawer.getByRole("button", { name: "Save split" }).click();
  await expect(drawer.locator("[data-split-lines]")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => sent.at(-1)?.body).toEqual({ lines: [] });
  await expect(drawer.locator("[data-split-lines]")).toHaveCount(0);
});

test("a zero amount is not sent and keeps the split", async ({ page }) => {
  const sent = writes(page);
  await openList(page, manualGym);
  await page
    .locator(".tx-block", { hasText: "Ironworks Gym" })
    .first()
    .locator("[data-tx-open]")
    .click();
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: "Split", exact: true }).click();
  await drawer.getByLabel("Line 1 amount").fill("100");
  await drawer.getByRole("button", { name: "Save split" }).click();
  await expect(drawer.locator("[data-split-lines]")).toBeVisible();
  const before = sent.length;
  const amount = drawer.getByLabel("Amount");
  await amount.fill("0");
  await amount.press("Enter");
  await expect(drawer.locator("[data-split-lines]")).toBeVisible();
  expect(sent.length).toBe(before);
});

test("linking and removing a payback each toast with Undo", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page
    .locator(".tx-block", { hasText: "Dana Brooks" })
    .first()
    .locator("[data-tx-open]")
    .click();
  const drawer = page.locator(".drawer");
  await pick(drawer, "Payback", "Harbor Ramen Group");
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Payback linked");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(drawer.getByRole("button", { name: /^Payback/ })).toContainText("None");
  await pick(drawer, "Payback", "Harbor Ramen Group");
  await expect(toast).toContainText("Payback linked");
  await pick(drawer, "Payback", "None");
  await expect(toast).toContainText("Payback removed");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(drawer.getByRole("button", { name: /^Payback/ })).toContainText(
    "Harbor Ramen Group",
  );
});
