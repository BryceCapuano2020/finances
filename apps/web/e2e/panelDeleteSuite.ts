import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const LIST = "/spending/transactions";
const row = (page: Page, id: string) => page.locator(`[data-tx-id="${id}"]`);
const drawer = (page: Page) => page.locator(".drawer:not(.leaving)");
const toast = (page: Page) => page.locator(".toast:not(.leaving)");
const remove = (page: Page) => drawer(page).getByRole("button", { name: "Delete" });
const undo = (page: Page) => toast(page).getByRole("button", { name: "Undo" });

const open = async (page: Page, id: string) => {
  await row(page, id).locator(".tx-main").click();
  await expect(drawer(page)).toBeVisible();
};

const openCounting = async (page: Page, snapshot = demoSnapshot()) => {
  const sent: unknown[] = [];
  await openLive(page, LIST, {
    "GET /api/snapshot": respond(200, snapshot),
    "GET /api/transactions": respond(200, snapshot.transactions),
    "DELETE /api/transactions": (r) => {
      sent.push(r.request().postDataJSON());
      return respond(200, { changeId: "c1" })(r);
    },
  });
  await expect(page.locator(".tx-block").first()).toBeVisible();
  return sent;
};

export const definePanelDeleteTests = () => {
  test("a linked row says what goes with it, and Undo brings it back whole", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs += 1;
      return d.dismiss();
    });
    await openDemo(page, LIST);
    await open(page, "t-gear");
    await expect(drawer(page).locator("#delete-effects")).toContainText("Payback link");
    const netCost = (await drawer(page).locator(".net-cost summary").textContent()) ?? "";
    await remove(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(row(page, "t-gear")).toHaveCount(0);
    await expect(toast(page)).toContainText("Deleted Gear Depot");
    await expect(page.getByText("Transaction not found")).toHaveCount(0);
    await undo(page).click();
    await expect(row(page, "t-gear").locator(".tx-main")).toBeFocused();
    await open(page, "t-gear");
    await expect(drawer(page).locator(".net-cost summary")).toHaveText(netCost);
    expect(dialogs).toBe(0);
  });

  test("a plain row shows no list of what goes with it", async ({ page }) => {
    await openDemo(page, LIST);
    await page.locator(".tx-main").first().click();
    await expect(remove(page)).toBeVisible();
    await expect(drawer(page).locator("#delete-effects")).toHaveCount(0);
  });

  test("nothing is sent until the Undo toast expires", async ({ page }) => {
    const sent = await openCounting(page);
    await open(page, "t-gear");
    await remove(page).click();
    await expect(row(page, "t-gear")).toHaveCount(0);
    await page.clock.runFor(5_000);
    expect(sent).toEqual([]);
    await page.mouse.move(0, 0);
    await page.clock.runFor(6_000);
    await expect.poll(() => sent).toEqual([{ ids: ["t-gear"], unlink: true }]);
    await expect(row(page, "t-gear")).toHaveCount(0);
  });

  test("two deletes share one Undo and neither is sent", async ({ page }) => {
    const sent = await openCounting(page);
    for (const id of ["t-gear", "t-lee"]) {
      await open(page, id);
      await remove(page).click();
      await expect(row(page, id)).toHaveCount(0);
    }
    await expect(toast(page)).toContainText("2 deleted");
    await undo(page).click();
    await expect(row(page, "t-gear")).toBeVisible();
    await expect(row(page, "t-lee")).toBeVisible();
    await page.clock.runFor(30_000);
    expect(sent).toEqual([]);
  });

  test("a split row says so before it goes", async ({ page }) => {
    const snapshot = demoSnapshot();
    const split = snapshot.transactions.find((t) => t.id === "t-gear");
    if (split)
      split.splits = [
        { categoryId: "shopping", amountCents: -2000 },
        { categoryId: "travel", amountCents: split.amountCents + 2000 },
      ];
    await openCounting(page, snapshot);
    await open(page, "t-gear");
    await expect(drawer(page).locator("#delete-effects")).toContainText(
      "2 split lines, Payback link",
    );
    await remove(page).click();
    await expect(row(page, "t-gear")).toHaveCount(0);
    await undo(page).click();
    await expect(row(page, "t-gear")).toBeVisible();
  });

  test("keyboard deletes and undoes", async ({ page }) => {
    await openDemo(page, LIST);
    await row(page, "t-gear").locator(".tx-main").focus();
    await page.keyboard.press("Enter");
    await expect(drawer(page)).toBeVisible();
    await remove(page).focus();
    await expect(remove(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(row(page, "t-gear")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(row(page, "t-gear")).toBeVisible();
  });

  test("the drawer on another screen deletes too", async ({ page }) => {
    await openDemo(page, "/spending/category/shopping");
    const first = page.locator(".tx-main").first();
    const id = await page.locator("[data-tx-id]").first().getAttribute("data-tx-id");
    await first.click();
    await remove(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(row(page, id ?? "")).toHaveCount(0);
    await undo(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(row(page, id ?? "")).toBeVisible();
  });

  test("a save that lands late leaves the Delete toast and its Undo", async ({ page }) => {
    const snapshot = demoSnapshot();
    const sent: string[] = [];
    let land = () => {};
    const held = new Promise<void>((done) => {
      land = done;
    });
    await openLive(page, LIST, {
      "GET /api/snapshot": respond(200, snapshot),
      "GET /api/transactions": respond(200, snapshot.transactions),
      "PATCH /api/transactions/t-gear": async (r) => {
        await held;
        await respond(200, {})(r);
      },
      "DELETE /api/transactions": (r) => {
        sent.push("delete");
        return respond(200, { changeId: "c1" })(r);
      },
    });
    await open(page, "t-gear");
    await pick(drawer(page), "Category", "Travel");
    await remove(page).click();
    const answered = page.waitForResponse("**/api/transactions/t-gear");
    land();
    await answered;
    await page.evaluate(() => new Promise((done) => queueMicrotask(() => done(null))));
    await expect(toast(page)).toContainText("Deleted Gear Depot");
    await expect(undo(page)).toBeVisible();
    expect(sent).toEqual([]);
  });

  test("Review drops the card of a deleted row and Undo brings it back", async ({ page }) => {
    await openDemo(page, "/review");
    const card = page.getByRole("region", { name: "Transaction", exact: true }).first();
    await expect(card).toContainText("Riley Chen");
    const refund = await card.innerText();
    const left = page.getByText(/\d+ to review/).first();
    const before = await left.innerText();
    await goTo(page, `${LIST}?tx=t556`);
    await remove(page).click();
    await goTo(page, "/review");
    await expect(page.locator("main h1")).toHaveText("Review");
    await expect(left).not.toHaveText(before);
    await expect(card).not.toHaveText(refund, { useInnerText: true });
    await undo(page).click();
    await expect(left).toHaveText(before);
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 1024, height: 768 },
  ]) {
    test(`the panel fits without scrolling at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openDemo(page, LIST);
      await open(page, "t-gear");
      await expect
        .poll(() => drawer(page).evaluate((el) => el.scrollHeight - el.clientHeight))
        .toBeLessThanOrEqual(0);
    });
  }

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 667 },
    { width: 375, height: 667 },
    { width: 360, height: 667 },
  ]) {
    test(`Delete ends the Reviewed row at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openDemo(page, LIST);
      await open(page, "t-gear");
      const middle = async (name: string) => {
        const box = await drawer(page).getByRole("button", { name }).boundingBox();
        return (box?.y ?? 0) + (box?.height ?? 0) / 2;
      };
      await expect
        .poll(async () => Math.abs((await middle("Delete")) - (await middle("Reviewed"))))
        .toBeLessThan(2);
    });
  }

  test("Delete stays on the Reviewed row when Recurring wraps", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openDemo(page, LIST);
    await open(page, "t530");
    const top = async (name: string) =>
      (await drawer(page).getByRole("button", { name }).boundingBox())?.y ?? 0;
    await expect
      .poll(async () => Math.abs((await top("Delete")) - (await top("Reviewed"))))
      .toBeLessThan(10);
    expect(await top("Recurring")).toBeGreaterThan(await top("Delete"));
  });

  test.describe("short phone sheet", () => {
    test.use({ viewport: { width: 390, height: 667 }, hasTouch: true });

    test("the notes box is one line high", async ({ page }) => {
      await openDemo(page, LIST);
      await row(page, "t-gear").locator(".tx-main").tap();
      const notes = drawer(page).getByRole("textbox", { name: "Notes" });
      await expect.poll(async () => (await notes.boundingBox())?.height).toBeLessThanOrEqual(44);
    });
  });

  test.describe("phone sheet", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("deletes and undoes", async ({ page }) => {
      await openDemo(page, LIST);
      await row(page, "t-gear").locator(".tx-main").tap();
      await expect(drawer(page)).toBeVisible();
      await remove(page).tap();
      await expect(drawer(page)).toHaveCount(0);
      await expect(row(page, "t-gear")).toHaveCount(0);
      await undo(page).tap();
      await expect(row(page, "t-gear")).toBeVisible();
    });
  });
};
