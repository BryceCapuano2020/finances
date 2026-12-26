import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const snapshot = () => {
  const demo = demoSnapshot();
  const template = demo.transactions[0];
  const category = demo.categories.find((c) => c.kind === "expense" && !c.disabled);
  if (!template || !category) throw new Error("fixture changed");
  const row = (id: string, merchant: string, day: number, extra: object = {}) => ({
    ...template,
    id,
    merchant,
    rawDescription: merchant,
    notes: "",
    date: `2026-12-0${day}`,
    amountCents: -1200,
    categoryId: category.id,
    reviewed: false,
    pending: false,
    tagIds: [],
    ...extra,
  });
  const half = { categoryId: category.id, amountCents: -600 };
  return {
    ...demo,
    tags: [{ id: "trip", name: "Trip" }],
    transactions: [
      row("cafe", "Example Cafe", 5),
      row("shop", "Corner Market", 4),
      row("both", "Two Aisles", 3, { splits: [half, half] }),
      row("wait", "Example Fuel", 2, { pending: true }),
    ],
  };
};

interface Sent {
  method: string;
  path: string;
  body: unknown;
}

const open = async (page: Page, fail = false) => {
  const sent: Sent[] = [];
  const data = snapshot();
  const record =
    (answer: object, status = 200) =>
    async (r: Route) => {
      const q = r.request();
      sent.push({ method: q.method(), path: new URL(q.url()).pathname, body: q.postDataJSON() });
      await r.fulfill({ status, json: answer });
    };
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill({ json: data }),
    "GET /api/transactions": (r) => r.fulfill({ json: data.transactions }),
    "PATCH /api/transactions": fail
      ? record({ error: "No room" }, 500)
      : async (r) => {
          const { ids, set } = r.request().postDataJSON() as { ids: string[]; set: object };
          const skipped = "categoryId" in set && ids.includes("both") ? [{ id: "both" }] : [];
          await record({ changeId: "c1", skipped })(r);
        },
    "POST /api/changes/c1/undo": record({}),
  });
  await expect(page.locator(".tx-block")).toHaveCount(4);
  return { sent, data };
};

const bar = (page: Page) => page.getByRole("toolbar", { name: "Selected transactions" });
const box = (page: Page, merchant: string) =>
  page.getByRole("checkbox", { name: `Select ${merchant}` });
const rowOf = (page: Page, id: string) => page.locator(`[data-tx-id="${id}"]`);
const toast = (page: Page) => page.locator(".toast");
const panel = (page: Page) => page.getByLabel("Transaction details", { exact: true });

const search = (page: Page) => page.getByRole("searchbox", { name: "Search" });
const startSelecting = (page: Page) =>
  page.getByRole("button", { name: "Select", exact: true }).click();

for (const width of [1440, 390])
  test(`one category on the picked rows, one request and one Undo, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const { sent, data } = await open(page);
    const target = data.categories.find(
      (c) => c.kind === "expense" && !c.disabled && c.id !== data.transactions[0]?.categoryId,
    );
    if (!target) throw new Error("fixture changed");
    await startSelecting(page);
    await expect(page.getByRole("button", { name: /Mark .* reviewed/ })).toHaveCount(0);
    await box(page, "Example Cafe").check();
    await rowOf(page, "both").locator(".tx-main").click();
    await expect(panel(page)).toHaveCount(0);
    await expect(bar(page)).toContainText("2 selected");
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await bar(page).getByRole("button", { name: "Category" }).click();
    await expect(page.getByRole("dialog", { name: "Pick a category" })).toBeInViewport({
      ratio: 1,
    });
    await page.getByRole("textbox", { name: "Category" }).fill(target.name);
    await page.keyboard.press("Enter");
    await expect(rowOf(page, "cafe")).toContainText(target.name);
    await expect(rowOf(page, "both")).toContainText("Split");
    await expect(toast(page)).toContainText("Moved 1, skipped 1 split transaction");
    expect(sent).toEqual([
      {
        method: "PATCH",
        path: "/api/transactions",
        body: { ids: ["cafe", "both"], set: { categoryId: target.id } },
      },
    ]);
    const undo = toast(page).getByRole("button", { name: "Undo" });
    const gap = await undo.evaluate((el) => {
      const bar = document.querySelector(".select-bar")?.getBoundingClientRect();
      return (bar?.top ?? 0) - el.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThan(0);
    await undo.click();
    await expect(rowOf(page, "cafe")).not.toContainText(target.name);
    await expect
      .poll(() => sent.map((s) => s.path))
      .toEqual(["/api/transactions", "/api/changes/c1/undo"]);
  });

test("Select all shows only on a narrowed list, and hidden rows are never touched", async ({
  page,
}) => {
  const { sent } = await open(page);
  await startSelecting(page);
  await expect(bar(page).getByRole("button", { name: /Select (all|first|none)/ })).toHaveCount(0);
  await search(page).fill("e");
  await bar(page)
    .getByRole("button", { name: /Select all \d/ })
    .click();
  await search(page).fill("Example");
  await expect(page.locator(".tx-block")).toHaveCount(2);
  await expect(bar(page)).toContainText("2 selected");
  await search(page).fill("");
  await expect(page.locator(".tx-block")).toHaveCount(4);
  await expect(bar(page)).toContainText("2 selected");
  await bar(page).getByRole("button", { name: "Tag" }).click();
  await page.getByRole("button", { name: "#Trip" }).click();
  await expect(toast(page)).toContainText("Tagged 2 #Trip");
  expect(sent[0]?.body).toEqual({ ids: ["cafe", "wait"], set: {}, addTags: ["trip"] });
});

test("a list with older rows still to load has no Select all", async ({ page }) => {
  const data = snapshot();
  const many = Array.from({ length: 500 }, (_, i) => ({
    ...data.transactions[0],
    id: `m${i}`,
  }));
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill({ json: data }),
    "GET /api/transactions": (r) => r.fulfill({ json: many }),
  });
  await search(page).fill("Example");
  await expect(page.locator(".tx-block").first()).toBeVisible();
  await startSelecting(page);
  await expect(bar(page)).toContainText("0 selected");
  await expect(bar(page).getByRole("button", { name: /Select (all|first)/ })).toHaveCount(0);
});

test("the picked rows stay picked for a second change", async ({ page }) => {
  const { sent } = await open(page);
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await bar(page).getByRole("button", { name: "Category" }).click();
  await page.keyboard.press("Enter");
  await expect(bar(page)).toContainText("1 selected");
  await bar(page).getByRole("button", { name: "Tag" }).click();
  await page.getByRole("button", { name: "#Trip" }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]?.body).toMatchObject({ ids: ["cafe"] });
});

test("Back ends the selection and keeps the page and its filter", async ({ page }) => {
  await open(page);
  await startSelecting(page);
  await search(page).fill("Example");
  await box(page, "Example Cafe").check();
  await page.goBack();
  await expect(bar(page)).toHaveCount(0);
  await expect(search(page)).toHaveValue("Example");
  await expect(page).toHaveURL(/transactions\?.*Example/);
});

test("Done leaves no extra step behind for Back", async ({ page }) => {
  await open(page);
  await page.goto("/#/spending");
  await page.goto("/#/spending/transactions");
  await expect(page.locator(".tx-block")).toHaveCount(4);
  await startSelecting(page);
  await bar(page).getByRole("button", { name: "Done" }).click();
  await expect(bar(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/#\/spending$/);
});

test("Escape and Cmd+Z work with a checkbox focused", async ({ page }) => {
  const { sent } = await open(page);
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await bar(page).getByRole("button", { name: "Reviewed" }).click();
  await expect(toast(page)).toContainText("Marked 1 reviewed");
  await box(page, "Corner Market").check();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => sent.map((s) => s.path)).toContain("/api/changes/c1/undo");
  await box(page, "Corner Market").focus();
  await page.keyboard.press("Escape");
  await expect(bar(page)).toHaveCount(0);
});

// React draws the deferred list from a posted message. Holding those keeps the list on its old rows.
const holdRedraw = (page: Page) =>
  page.evaluate(() => {
    const send = MessagePort.prototype.postMessage;
    const waiting: MessagePort[] = [];
    MessagePort.prototype.postMessage = function (this: MessagePort) {
      waiting.push(this);
    };
    Object.assign(window, {
      redraw: () => {
        MessagePort.prototype.postMessage = send;
        for (const port of waiting) port.postMessage(null);
      },
    });
  });

test("a tag made before the list redraws for a search waits for the new rows", async ({ page }) => {
  const { sent } = await open(page);
  let made: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    made = resolve;
  });
  await page.route("**/api/tags", async (r) => {
    await held;
    await r.fulfill({ status: 201, json: { id: "fresh", name: "Fresh" } });
  });
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await box(page, "Corner Market").check();
  await bar(page).getByRole("button", { name: "Tag" }).click();
  await page.getByRole("textbox", { name: "Tag" }).fill("Fresh");
  await page.keyboard.press("Enter");
  await expect(bar(page).getByRole("button", { name: "Reviewed" })).toBeDisabled();
  await holdRedraw(page);
  await search(page).fill("Example");
  const answered = page.waitForResponse("**/api/tags");
  made();
  await (await answered).finished();
  await expect(page.locator(".tx-block")).toHaveCount(4);
  expect(sent).toEqual([]);
  await page.evaluate(() => (window as unknown as { redraw: () => void }).redraw());
  await expect
    .poll(() => sent.map((s) => s.body))
    .toEqual([{ ids: ["cafe"], set: {}, addTags: ["fresh"] }]);
});

test("a tag made while a search leaves no row writes nothing and frees the bar", async ({
  page,
}) => {
  const { sent } = await open(page);
  let made: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    made = resolve;
  });
  await page.route("**/api/tags", async (r) => {
    await held;
    await r.fulfill({ status: 201, json: { id: "fresh", name: "Fresh" } });
  });
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await bar(page).getByRole("button", { name: "Tag" }).click();
  await page.getByRole("textbox", { name: "Tag" }).fill("Fresh");
  await page.keyboard.press("Enter");
  await search(page).fill("no such merchant");
  await expect(page.locator(".tx-block")).toHaveCount(0);
  made();
  await search(page).fill("");
  await box(page, "Example Cafe").check();
  await expect(bar(page).getByRole("button", { name: "Reviewed" })).toBeEnabled();
  expect(sent).toEqual([]);
});

for (const after of ["a search", "Done"])
  test(`a tag made while ${after} happens writes no row that was left out`, async ({ page }) => {
    const { sent } = await open(page);
    let made: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      made = resolve;
    });
    await page.route("**/api/tags", async (r) => {
      await held;
      await r.fulfill({ status: 201, json: { id: "fresh", name: "Fresh" } });
    });
    await startSelecting(page);
    await box(page, "Example Cafe").check();
    await box(page, "Corner Market").check();
    await bar(page).getByRole("button", { name: "Tag" }).click();
    await page.getByRole("textbox", { name: "Tag" }).fill("Fresh");
    await page.keyboard.press("Enter");
    await expect(bar(page).getByRole("button", { name: "Reviewed" })).toBeDisabled();
    if (after === "Done") await bar(page).getByRole("button", { name: "Done" }).click();
    else await search(page).fill("Example");
    made();
    if (after === "Done") {
      await page.clock.runFor(1000);
      expect(sent).toEqual([]);
    } else
      await expect
        .poll(() => sent.map((s) => s.body))
        .toEqual([{ ids: ["cafe"], set: {}, addTags: ["fresh"] }]);
  });

test("an Undo that leaves rows as they are says so", async ({ page }) => {
  await open(page);
  await page.route("**/api/changes/c1/undo", (r) => r.fulfill({ json: { skipped: [{}] } }));
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await bar(page).getByRole("button", { name: "Reviewed" }).click();
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText("Not undone for 1, changed since");
});

test("the category list stays above the phone keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await bar(page).getByRole("button", { name: "Category" }).click();
  await page.evaluate(() => {
    const view = window.visualViewport as VisualViewport;
    Object.defineProperty(view, "height", { configurable: true, get: () => 508 });
    view.dispatchEvent(new Event("resize"));
  });
  const picker = page.getByRole("dialog", { name: "Pick a category" });
  await expect
    .poll(async () => {
      const b = await bar(page).boundingBox();
      return (b?.y ?? 0) + (b?.height ?? 0);
    })
    .toBeLessThanOrEqual(508);
  const top = (await picker.boundingBox())?.y ?? 0;
  expect(top).toBeGreaterThan(150);
  await expect
    .poll(async () => {
      const row = await rowOf(page, "cafe").boundingBox();
      return row && row.y >= 0 ? row.y + row.height : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(top);
});

test("Reviewed marks the picked rows, and Done brings the review marks back", async ({ page }) => {
  const { sent } = await open(page);
  await startSelecting(page);
  await expect(bar(page).getByRole("button", { name: "Reviewed" })).toBeDisabled();
  await box(page, "Example Cafe").check();
  await box(page, "Example Fuel").check();
  await bar(page).getByRole("button", { name: "Reviewed" }).click();
  await expect(toast(page)).toContainText("Marked 2 reviewed");
  expect(sent[0]?.body).toEqual({ ids: ["cafe", "wait"], set: { reviewed: true } });
  await bar(page).getByRole("button", { name: "Done" }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reviewed, mark Example Cafe unreviewed" }),
  ).toBeVisible();
});

test("a refused save puts the rows back and says why", async ({ page }) => {
  await open(page, true);
  await startSelecting(page);
  await box(page, "Example Cafe").check();
  await bar(page).getByRole("button", { name: "Reviewed" }).click();
  await expect(toast(page)).toContainText("No room");
  await page.keyboard.press("Escape");
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark Example Cafe reviewed" })).toBeVisible();
});

test("Back ends the selection after the grouping changed", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^Group/ }).click();
  await page.locator(".menu-popover").getByRole("button", { name: "Category" }).click();
  await startSelecting(page);
  await page.goBack();
  await expect(bar(page)).toHaveCount(0);
});

test("Done after a new search keeps the place on the page", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 300 });
  await open(page);
  await startSelecting(page);
  // The URL changes before the list redraws, and the redraw jumps to the top. A search that
  // drops rows shows when the redraw is done, so it cannot undo the scroll below.
  await search(page).fill("Example");
  await expect(page.locator(".tx-block")).toHaveCount(2);
  // The router learns the position from the scroll event, so wait for that too.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        window.addEventListener("scroll", resolve, { once: true });
        window.scrollTo(0, 200);
      }),
  );
  expect(await page.evaluate(() => window.scrollY)).toBe(200);
  await bar(page).getByRole("button", { name: "Done" }).click();
  await expect(bar(page)).toHaveCount(0);
  // The bar leaves before history.back() lands.
  await expect.poll(() => page.evaluate(() => window.history.state?.selecting)).toBeFalsy();
  await page.clock.runFor(500);
  await expect(search(page)).toHaveValue("Example");
  expect(await page.evaluate(() => window.scrollY)).toBe(200);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  const touch = async (page: Page, id: string, ms: number, drag = 0) => {
    const at = await rowOf(page, id).locator(".tx-main").boundingBox();
    if (!at) throw new Error("no row");
    const cdp = await page.context().newCDPSession(page);
    const point = { x: at.x + 40, y: at.y + at.height / 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    if (drag)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: point.x, y: point.y - drag }],
      });
    await page.clock.runFor(ms);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  };

  test("holding a row starts with it picked, and a tap then picks the next", async ({ page }) => {
    await open(page);
    await touch(page, "cafe", 700);
    await expect(bar(page)).toContainText("1 selected");
    await expect(box(page, "Example Cafe")).toBeChecked();
    await expect(panel(page)).toHaveCount(0);
    await rowOf(page, "shop").locator(".tx-main").tap();
    await expect(bar(page)).toContainText("2 selected");
    await expect(panel(page)).toHaveCount(0);
  });

  test("holding a row under an open panel leaves the panel able to close", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await open(page);
    await rowOf(page, "cafe").locator(".tx-main").tap();
    await expect(panel(page)).toBeVisible();
    await touch(page, "shop", 700);
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(panel(page)).toHaveCount(0);
  });

  test("a short touch or a scroll does not start selecting", async ({ page }) => {
    await open(page);
    await touch(page, "cafe", 700, 80);
    await expect(bar(page)).toHaveCount(0);
    await rowOf(page, "cafe").locator(".tx-main").tap();
    await expect(panel(page)).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
  });
});

test("leaving the screen while selecting leaves no dead Back press", async ({ page }) => {
  await open(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL(/#\/spending$/);
  await nav.getByRole("link", { name: "Transactions", exact: true }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await nav.getByRole("link", { name: "Wealth", exact: true }).click();
  await expect(page).toHaveURL(/#\/wealth/);
  await expect(page.locator("main h1")).toHaveText("Wealth");
  await page.goBack();
  await expect(page).toHaveURL(/#\/spending\/transactions/);
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.history.state?.selecting)).toBeFalsy();
  await page.goBack();
  await expect(page).toHaveURL(/#\/spending$/);
});
