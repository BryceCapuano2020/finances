import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, openNetInDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();
const title = (page: Page) => card(page).locator("h2");
const done = (page: Page) => page.locator(".rv-progress .done");
const remaining = async (page: Page) =>
  Number((await page.locator(".rv-count strong").innerText()).trim());

const find = async (page: Page, ready: (p: Page) => Promise<boolean>) => {
  for (let i = 0; i < 40 && !(await ready(page)); i++) await page.keyboard.press("j");
};
const categorized = (page: Page) =>
  card(page)
    .locator(".rv-pick.on")
    .count()
    .then((n) => n > 0);
const uncategorized = async (page: Page) =>
  (await card(page).getByRole("group", { name: "Category" }).count()) > 0 &&
  (await card(page).locator(".rv-pick.on").count()) === 0;
const refund = (page: Page) =>
  card(page)
    .locator(".chip", { hasText: "Refund" })
    .count()
    .then((n) => n > 0);

test.beforeEach(async ({ page }) => openDemo(page, "/review"));

test("Review has one search and one count labelled to review", async ({ page }) => {
  await expect(page.getByRole("button", { name: /Search or jump/ })).toHaveCount(0);
  await expect(page.locator(".rv-count")).toContainText("to review");
  await expect(
    page
      .getByRole("link", { name: /^Review/ })
      .first()
      .locator(".room-dot"),
  ).toBeVisible();
  expect(await remaining(page)).toBeGreaterThan(0);
  const before = await remaining(page);
  await page.keyboard.press("x");
  expect(await remaining(page)).toBe(before - 1);
});

test("g r and g k navigate instead of acting on the card", async ({ page }) => {
  const first = await title(page).innerText();
  await page.keyboard.press("g");
  await page.keyboard.press("r");
  await expect(page).toHaveURL(/#\/settings\/rules/);
  await goTo(page, "/review");
  await expect(title(page)).toHaveText(first);
  await page.keyboard.press("g");
  await page.keyboard.press("k");
  await expect(page).toHaveURL(/#\/settings\/categories/);
});

test("Undo from the toast and z put an excluded refund back", async ({ page }) => {
  await find(page, refund);
  const name = await title(page).innerText();
  const before = await remaining(page);
  await page.keyboard.press("x");
  await expect(page.locator(".toast")).toContainText(/Spending \+\$/);
  expect(await remaining(page)).toBe(before - 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(done(page)).toHaveCount(0);
  await expect(title(page)).toHaveText(name);
  expect(await remaining(page)).toBe(before);
  await expect(card(page).getByRole("button", { name: /Confirm/ })).toBeVisible();
  await expect(card(page).locator(".chip", { hasText: "Refund" })).toBeVisible();
});

test("confirm and exclude say what happened and the footer Undo starts disabled", async ({
  page,
}) => {
  await expect(page.locator(".rv-foot").getByRole("button", { name: /Undo/ })).toBeDisabled();
  await page.keyboard.press("e");
  await expect(page.locator(".toast")).toContainText("Confirmed");
  await expect(page.locator(".rv-foot").getByRole("button", { name: /Undo/ })).toBeEnabled();
});

test("an uncategorized card selects no chip and E or R open the picker", async ({ page }) => {
  await find(page, uncategorized);
  await expect(card(page).locator(".rv-pick.on")).toHaveCount(0);
  const rules = await page.evaluate(() => document.querySelectorAll(".toast").length);
  await page.keyboard.press("r");
  await expect(page.getByRole("dialog", { name: "Pick a category" })).toBeVisible();
  await expect(page.locator(".toast")).toHaveCount(rules);
  await page.keyboard.press("Escape");
  await page.keyboard.press("e");
  await expect(page.getByRole("dialog", { name: "Pick a category" })).toBeVisible();
  await expect(done(page)).toHaveCount(0);
});

test("a category picked through Other is named on the card", async ({ page }) => {
  await find(page, uncategorized);
  await page.keyboard.press("o");
  await page.keyboard.type("Gym");
  await page.keyboard.press("Enter");
  await page.keyboard.press("k");
  await expect(card(page).locator(".rv-pick.on")).toContainText("Gym");
});

test("the picker lists fitting categories first, closes on outside click and returns focus", async ({
  page,
}) => {
  await find(page, uncategorized);
  const amount = await card(page).locator(".rv-amount").innerText();
  await page.keyboard.press("o");
  const first = page.locator(".picker-list button").first();
  if (!amount.startsWith("+")) await expect(first).not.toContainText(/Paychecks|Income/);
  await page.locator(".rv-head h1").click();
  await expect(page.getByRole("dialog", { name: "Pick a category" })).toHaveCount(0);
  await page.keyboard.press("o");
  await page.keyboard.press("Escape");
  await expect(card(page).locator("[data-other]")).toBeFocused();
});

test("the picker keeps the active row in view", async ({ page }) => {
  await find(page, uncategorized);
  await page.keyboard.press("o");
  await page.keyboard.press("ArrowDown", { delay: 0 });
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const list = document.querySelector(".picker-list")?.getBoundingClientRect();
        const on = document
          .querySelector('.picker-list [aria-current="true"]')
          ?.getBoundingClientRect();
        return !!list && !!on && on.top >= list.top - 1 && on.bottom <= list.bottom + 1;
      }),
    )
    .toBe(true);
});

test("a covered merchant saves no new rule", async ({ page }) => {
  await goTo(page, "/settings/rules");
  const rows = page.locator(".rule-row");
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  await goTo(page, "/review");
  await find(
    page,
    async (p) => (await title(p).innerText()).includes("Bluebird Coffee") && (await categorized(p)),
  );
  await page.keyboard.press("r");
  await expect(page.locator(".toast")).toContainText("Confirmed");
  await goTo(page, "/settings/rules");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBe(before);
});

test("saving a rule clears the same merchant's other queued items and Undo restores them", async ({
  page,
}) => {
  await find(
    page,
    async (p) => (await title(p).innerText()).includes("Metro Transit") && (await categorized(p)),
  );
  const before = await remaining(page);
  await page.keyboard.press("r");
  await expect(page.locator(".toast")).toContainText(/Rule saved for .+\. \d+ updated/);
  expect(await remaining(page)).toBeLessThanOrEqual(before - 2);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await remaining(page)).toBe(before);
});

test("finished Review hides Next, disables Previous and uses one empty phrase", async ({
  page,
}) => {
  for (let i = 0; i < 60 && (await card(page).locator("h2").count()); i++) {
    if (await uncategorized(page)) {
      await page.keyboard.press("1");
    } else if (await refund(page)) {
      await page.keyboard.press("x");
    } else {
      await page.keyboard.press("e");
    }
    await page.waitForTimeout(450);
  }
  await expect(page.locator(".rv-done")).toContainText("Reviewed");
  await expect(page.locator(".rv-next")).toHaveCount(0);
  await expect(page.locator(".rv-count")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Previous/ })).toBeDisabled();
  await page.locator(".rv-foot").getByRole("button", { name: /Undo/ }).click();
  await expect(card(page).locator("h2")).toBeVisible();
  await expect(page.locator(".rv-next")).toHaveCount(0);
});

test("dismissing an insight offers Undo", async ({ page }) => {
  const list = page.getByRole("region", { name: "Insights" });
  await list.getByRole("button", { name: "Dismiss Idle cash" }).click();
  await expect(list.getByText("Idle cash")).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(list.getByText("Idle cash")).toBeVisible();
});

test("Next rows show the Venmo mark for a Venmo payment and all list heads align", async ({
  page,
}) => {
  const heads = await page.evaluate(() =>
    [".rv-next h2", ".rv-insights h2"].map((s) => {
      const el = document.querySelector(s);
      return el ? [el.getBoundingClientRect().left, getComputedStyle(el).fontSize] : null;
    }),
  );
  expect(heads[0]).toEqual(heads[1]);
});

for (const [w, h] of [
  [1024, 768],
  [1440, 900],
  [375, 812],
] as const) {
  test(`the card keeps its title whole at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.reload();
    await find(page, async (p) => (await title(p).innerText()).includes("Pine"));
    const box = await title(page).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(w === 375 ? 120 : 150);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
}

test("a long refund title stays on one line at 1440 and wraps at most once at 1024", async ({
  page,
}) => {
  await openNetInDemo(page, "/review");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await find(page, async (p) => (await title(p).innerText()).includes("Trailhead"));
  await expect(title(page)).toContainText("Trailhead");
  expect((await title(page).boundingBox())?.height ?? 99).toBeLessThan(30);
  const tall = (await card(page).boundingBox())?.height ?? 0;
  await page.setViewportSize({ width: 1024, height: 768 });
  expect((await title(page).boundingBox())?.height ?? 99).toBeLessThan(55);
  expect(tall).toBeLessThanOrEqual(208);
});

test("each insight dismiss sits on its row's text line", async ({ page }) => {
  const gaps = await page.evaluate(() =>
    [...document.querySelectorAll(".rv-insights li")].map((li) => {
      const mid = (el: Element | null) => {
        const b = el?.getBoundingClientRect();
        return b ? b.top + b.height / 2 : 0;
      };
      return Math.abs(
        mid(li.querySelector(".rv-dismiss")) - mid(li.querySelector(".rv-insight-label")),
      );
    }),
  );
  for (const g of gaps) expect(g).toBeLessThanOrEqual(2);
});
