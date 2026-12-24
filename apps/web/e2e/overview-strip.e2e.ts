import {
  DEMO_TODAY,
  formatDollars,
  heroFigures,
  overviewStrip,
  periodOf,
  type Snapshot,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

type Edit = (snap: ReturnType<typeof demoSnapshot>) => void;

const flexibleIds = (snap: ReturnType<typeof demoSnapshot>) =>
  new Set(snap.categories.filter((c) => c.variability === "flexible").map((c) => c.id));

const openWith = async (page: Page, route: string, edit: Edit) => {
  const snap = demoSnapshot();
  edit(snap);
  await openLive(page, route, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snap) }),
  });
  await page.locator("main h1").waitFor();
  return snap;
};

const strip = (page: Page) => page.locator(".ov-strip");

const fits = async (page: Page) => {
  const width = await page.evaluate(() => window.innerWidth);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  const clipped = await strip(page).evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>("*")]
      .filter(
        (el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline",
      )
      .map((el) => el.className),
  );
  expect(clipped).toEqual([]);
  for (const box of await strip(page).locator("> *, .hero-stats > *").all()) {
    const b = await box.boundingBox();
    if (b) expect(b.x + b.width).toBeLessThanOrEqual(width);
  }
};

const customizeOffset = async (page: Page) => {
  const top = async (selector: string) => (await page.locator(selector).boundingBox())?.y ?? 0;
  return (await top(".ov-strip .customize")) - (await top(".ov-strip"));
};

for (const width of [1440, 390]) {
  test.describe(`Overview strip at ${width}`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("holds the two blocks and the Customize icon, with figures from core", async ({
      page,
    }) => {
      await openDemo(page, "/spending");
      const core = overviewStrip(demoSnapshot(), periodOf("month", DEMO_TODAY), DEMO_TODAY, {
        whole: true,
      });
      const hero = heroFigures(demoSnapshot(), "2026-12", DEMO_TODAY);
      const s = strip(page);
      await expect(s.locator(".hero-lead .label")).toHaveText("Flexible spending");
      const number = s.locator(".hero-number");
      expect(await number.evaluate((e) => getComputedStyle(e).fontSize)).toBe("17px");
      expect(await number.evaluate((e) => getComputedStyle(e).fontWeight)).toBe("600");
      await expect(s.locator(".hero-of")).toHaveText(core.flexible?.ofLabel ?? "");
      expect(await s.locator(".hero-of").evaluate((e) => getComputedStyle(e).fontWeight)).toBe(
        "400",
      );
      await expect(s.locator(".strip-flex .bar-tick")).toHaveCount(1);
      await expect(s.locator(".strip-flex .strip-sub span")).toHaveText([
        core.flexible?.leftLabel ?? "",
        core.flexible?.daysLabel ?? "",
      ]);
      expect(core.flexible?.daysLabel).toBe(`${hero.daysLeft} days to go`);
      await expect(s.locator(".strip-bills > *")).toHaveText([
        "Bills remaining",
        formatDollars(core.bills?.leftCents ?? 0),
      ]);
      const customize = s.getByRole("button", { name: "Customize" });
      await expect(customize).toHaveAttribute("title", "Customize");
      await expect(customize).toHaveText("");
      await expect(s.locator(".hero-fig")).toHaveCount(1);
      expect(await customizeOffset(page)).toBe(0);
      await fits(page);
    });

    test("an Overview without Net worth, To review or the old figures", async ({ page }) => {
      await openDemo(page, "/spending");
      const main = page.locator("main");
      await expect(main).not.toContainText(/net worth/i);
      for (const old of ["Plan left", "Bills left", "Bills still to pay", "Days left", "To review"])
        await expect(strip(page)).not.toContainText(old);
      await expect(strip(page).locator(".chip")).toHaveCount(0);
    });

    test("Review shows a dot and no number in the sidebar or tab bar", async ({ page }) => {
      await openDemo(page, "/spending");
      const nav = page.getByRole("navigation", { name: width < 700 ? "Tabs" : "Main" });
      await expect(nav.locator(".room-dot")).toBeVisible();
      await expect(nav.getByRole("link", { name: /^Review/ })).not.toHaveText(/\d/);
    });

    test("over the plan says over, fills the bar and turns it red", async ({ page }) => {
      const snap = await openWith(page, "/spending", (s) => {
        const ids = flexibleIds(s);
        for (const l of s.budget) if (ids.has(l.categoryId)) l.plannedCents = 10_000;
      });
      const core = overviewStrip(snap as Snapshot, periodOf("month", DEMO_TODAY), DEMO_TODAY);
      expect(core.flexible?.over).toBe(true);
      await expect(strip(page).locator(".strip-sub span").first()).toHaveText(
        core.flexible?.leftLabel ?? "",
      );
      await expect(strip(page).locator(".strip-sub span").first()).toHaveText(/ over$/);
      await expect(strip(page).locator(".bar .fill.bad")).toBeVisible();
      await fits(page);
    });

    test("no plan shows only the spent figure", async ({ page }) => {
      await openWith(page, "/spending", (s) => {
        const ids = flexibleIds(s);
        s.budget = s.budget.filter((l) => !ids.has(l.categoryId));
      });
      await expect(strip(page).locator(".hero-number")).toBeVisible();
      await expect(strip(page).locator(".hero-of")).toHaveCount(0);
      await expect(strip(page).locator(".bar")).toHaveCount(0);
      await expect(strip(page)).not.toContainText(/to spend|days to go| over/);
      await fits(page);
    });

    test("no unpaid bills hides the Bills block", async ({ page }) => {
      await openWith(page, "/spending", (s) => {
        s.schedule = [];
        for (const c of s.categories) if (c.variability === "fixed") c.variability = "non_monthly";
      });
      await expect(strip(page).locator(".hero-number")).toBeVisible();
      await expect(strip(page).locator(".strip-bills")).toHaveCount(0);
      await expect(strip(page)).not.toContainText("Bills remaining");
      expect(await customizeOffset(page)).toBe(0);
      await fits(page);
    });

    test("a past month keeps its final left and has no tick, days or bills", async ({ page }) => {
      const snap = await openWith(page, "/spending?p=month:2026-11-01", (s) => {
        const ids = flexibleIds(s);
        const dec = s.budget.filter((l) => ids.has(l.categoryId) && l.month === "2026-12");
        for (const l of dec) s.budget.push({ ...l, month: "2026-11", plannedCents: 150_000 });
      });
      const core = overviewStrip(snap as Snapshot, periodOf("month", "2026-11-15"), DEMO_TODAY);
      await expect(strip(page).locator(".strip-sub span")).toHaveText([
        core.flexible?.leftLabel ?? "",
      ]);
      await expect(strip(page).locator(".bar-tick")).toHaveCount(0);
      await expect(strip(page).locator(".strip-bills")).toHaveCount(0);
      await expect(strip(page)).not.toContainText("days to go");
      await fits(page);
    });

    test("Day, Week and Year keep the spent figure alone", async ({ page }) => {
      for (const p of ["day:2026-12-09", "week:2026-12-09", "year:2026-01-01"]) {
        await openDemo(page, `/spending?p=${p}`);
        await expect(strip(page).locator(".hero-number")).toBeVisible();
        await expect(strip(page).locator(".bar, .strip-bills, .hero-of")).toHaveCount(0);
        await expect(strip(page).getByRole("button", { name: "Customize" })).toBeVisible();
        await fits(page);
      }
    });

    test("an upcoming month shows bills and no tick or days", async ({ page }) => {
      await openDemo(page, "/spending?p=month:2027-01-01");
      await expect(strip(page).locator(".strip-bills .label")).toHaveText("Bills remaining");
      await expect(strip(page).locator(".bar-tick")).toHaveCount(0);
      await expect(strip(page)).not.toContainText("days to go");
      await fits(page);
    });

    test("Customize still offers Against and the chart follows", async ({ page }) => {
      await openDemo(page, "/spending");
      await strip(page).getByRole("button", { name: "Customize" }).click();
      await page.getByRole("radio", { name: "Difference only" }).check();
      await expect(strip(page).locator(".hero-lead .label")).toContainText("Against");
      await fits(page);
    });
  });
}
