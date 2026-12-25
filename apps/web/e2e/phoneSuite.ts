import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo, outlastToast } from "./helpers.ts";

const SIZES = [
  { width: 390, height: 844 },
  { width: 375, height: 812 },
] as const;
export const HARBOR_TAGS = ["weekend-trip", "reimbursable", "shared-with-roommate"];

export const openSheet = async (page: Page, id = "t-dinner") => {
  await openDemo(page, "/spending/transactions");
  await page.locator(`[data-tx-id="${id}"] [data-tx-open]`).click();
  await page.locator(".drawer").waitFor();
};

export const addTags = async (page: Page, tags: string[]) => {
  const input = page.locator(".drawer").getByLabel("Add tag");
  for (const tag of tags) {
    await input.fill(tag);
    await input.press("Enter");
  }
};

export const insideLayer = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const layer = document.querySelector(sel);
    const active = document.activeElement;
    return !!layer && !!active && active !== document.body && layer.contains(active);
  }, selector);

const SCAN = `
  const TARGET = 'a[href], button, select, textarea, input:not([type="hidden"]), summary, [role="button"], [role="tab"], [role="slider"], [tabindex]:not([tabindex="-1"])';
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !el.disabled;
  };
  const label = (el) =>
    (el.getAttribute("aria-label") || el.textContent || el.className || el.tagName).trim().slice(0, 40);
`;

const scanOnce = (page: Page, rootSelector: string | null) =>
  page.evaluate(
    ({ prelude, rootSelector }) => {
      const run = new Function(
        "rootSelector",
        `${prelude}
        const root = rootSelector ? document.querySelector(rootSelector) : document;
        const tabbar = document.querySelector(".tabbar");
        const seen = [];
        for (const el of root.querySelectorAll(TARGET)) {
          if (!visible(el) || el.closest(".sankey")) continue;
          if (el.matches('input[type="checkbox"], input[type="radio"]') && el.closest("label, .switch")) continue;
          const r = el.getBoundingClientRect();
          let clipped = false;
          for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
            const o = getComputedStyle(a).overflowY;
            if ((o === "auto" || o === "scroll") && a.scrollHeight > a.clientHeight + 1) {
              const ar = a.getBoundingClientRect();
              if (r.top < ar.top || r.bottom > ar.bottom) clipped = true;
            }
          }
          if (clipped) continue;
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const pts = [[cx, cy], [cx, cy - 21], [cx, cy + 21], [cx - 21, cy], [cx + 21, cy]];
          if (pts.some(([x, y]) => x < 0 || y < 0 || x >= innerWidth || y >= innerHeight)) continue;
          const hits = pts.map(([x, y]) => document.elementFromPoint(x, y));
          const own = hits[0];
          if (!own || !(el === own || el.contains(own))) continue;
          if (tabbar && !el.closest(".tabbar") && hits.some((h) => h && tabbar.contains(h))) continue;
          const bad = hits.slice(1).some((h) => !h || !(el === h || el.contains(h)));
          seen.push({ key: label(el) + "|" + el.tagName + "|" + (el.className || ""), bad });
        }
        return seen;`,
      );
      return run(rootSelector) as { key: string; bad: boolean }[];
    },
    { prelude: SCAN, rootSelector },
  );

const scanRoute = async (page: Page) => {
  const stat = new Map<string, { scanned: number; failed: number }>();
  const record = (seen: { key: string; bad: boolean }[]) => {
    for (const s of seen) {
      const cur = stat.get(s.key) ?? { scanned: 0, failed: 0 };
      cur.scanned += 1;
      if (s.bad) cur.failed += 1;
      stat.set(s.key, cur);
    }
  };
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= Math.min(total, 6000); y += 300) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    record(await scanOnce(page, null));
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  return [...stat].filter(([, v]) => v.failed > 0).map(([k]) => k);
};

const animationsDone = (page: Page, selector: string) =>
  page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return !!el && el.getAnimations({ subtree: true }).every((a) => a.playState === "finished");
  }, selector);

const scanLayer = async (page: Page, selector: string) => {
  await animationsDone(page, selector);
  const stat = new Map<string, { scanned: number; failed: number }>();
  for (let step = 0; step < 8; step++) {
    for (const s of await scanOnce(page, selector)) {
      const cur = stat.get(s.key) ?? { scanned: 0, failed: 0 };
      cur.scanned += 1;
      if (s.bad) cur.failed += 1;
      stat.set(s.key, cur);
    }
    const more = await page.evaluate(
      ({ selector }) => {
        const el = document.querySelector(selector);
        if (!el || el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return false;
        el.scrollTop += 300;
        return true;
      },
      { selector },
    );
    if (!more) break;
  }
  return [...stat].filter(([, v]) => v.failed > 0).map(([k]) => k);
};

const smallFonts = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]), select, textarea, [contenteditable="true"]',
      ),
    ]
      .filter(
        (el) =>
          el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden",
      )
      .map((el) => ({
        what: `${el.tagName}.${el.className}`,
        size: Number.parseFloat(getComputedStyle(el).fontSize),
      }))
      .filter((f) => f.size < 16),
  );

export const definePhoneTests = (engine: "chromium" | "webkit") => {
  for (const size of SIZES) {
    test.describe(`phone ${engine} ${size.width}`, () => {
      test.use({
        viewport: size,
        hasTouch: true,
        isMobile: engine === "chromium",
      });

      test("review shows chevrons and filled actions", async ({ page }) => {
        await openDemo(page, "/review");
        for (const name of ["Previous", "Next"]) {
          const icon = page.getByRole("button", { name, exact: true }).locator("svg");
          const box = await icon.first().boundingBox();
          expect(box?.width ?? 0).toBeGreaterThanOrEqual(16);
        }
        const bg = (l: Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
        const card = await page
          .locator(".rv-inline")
          .first()
          .evaluate((el) => getComputedStyle(el.parentElement as Element).backgroundColor);
        const buttons = page.locator(".rv-inline button.rv-action");
        expect(await buttons.count()).toBeGreaterThanOrEqual(2);
        for (const b of await buttons.all()) {
          const color = await bg(b);
          expect(color).not.toBe("rgba(0, 0, 0, 0)");
          expect(color).not.toBe(card);
          expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
        expect(await bg(page.getByRole("button", { name: "Undo" }))).toBe("rgba(0, 0, 0, 0)");
        expect(await bg(page.getByRole("button", { name: "Next", exact: true }))).toBe(
          "rgba(0, 0, 0, 0)",
        );
      });

      test("the sheet covers the tab bar and its last control is reachable", async ({ page }) => {
        const realClock = engine === "chromium" && size.width === 390;
        if (!realClock) await page.clock.install();
        await openSheet(page);
        await addTags(page, ["a1", "a2", "a3", "a4"]);
        if (!realClock) await outlastToast(page);
        await expect(page.locator(".toast")).toHaveCount(0, { timeout: 15_000 });
        const covered = await page.evaluate(() => {
          const el = document.elementFromPoint(innerWidth / 2, innerHeight - 32);
          return !!el?.closest(".drawer");
        });
        expect(covered).toBe(true);
        await page.locator(".drawer").evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        const last = await page.evaluate(() => {
          const drawer = document.querySelector(".drawer") as HTMLElement;
          const items = [...drawer.querySelectorAll<HTMLElement>("button, input, .switch")].filter(
            (el) => el.getBoundingClientRect().height > 0,
          );
          const el = items.at(-1) as HTMLElement;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return {
            bottom: r.bottom,
            vh: innerHeight,
            hit: !!hit && (el === hit || el.contains(hit)),
          };
        });
        expect(last.bottom).toBeLessThanOrEqual(last.vh);
        expect(last.hit).toBe(true);
        await page
          .locator(".drawer")
          .getByRole("button", { name: /Mark .* reviewed|Reviewed/ })
          .first()
          .click();
        const toast = page.locator(".toast-region").first();
        await expect(toast).toBeVisible();
        const onTop = await toast.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !!hit && el.contains(hit);
        });
        expect(onTop).toBe(true);
      });

      test("three tags leave the merchant name whole and sit on line 2", async ({ page }) => {
        await openSheet(page, "t-dinner");
        await page.locator(".drawer").getByRole("button", { name: "Close details" }).click();
        await openDemo(page, "/spending/transactions");
        await page
          .locator(".tx-block", { hasText: "Harbor Ramen Group" })
          .first()
          .locator("[data-tx-open]")
          .click();
        await addTags(page, HARBOR_TAGS);
        await page.locator(".drawer").getByRole("button", { name: "Close details" }).click();
        const row = page.locator(".tx-block", { hasText: "Harbor Ramen Group" }).first();
        const name = row.locator(".merchant-name");
        const dims = await name.evaluate((el) => ({
          client: el.clientWidth,
          scroll: el.scrollWidth,
        }));
        expect(dims.client).toBe(dims.scroll);
        expect(dims.client).toBeGreaterThanOrEqual(120);
        const nameBottom = (await name.boundingBox())?.y ?? 0;
        const nameHeight = (await name.boundingBox())?.height ?? 0;
        const tag = row.locator(".tag", { hasText: "#weekend-trip" });
        expect((await tag.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(
          nameBottom + nameHeight - 1,
        );
      });

      test("every row shows its category on line 2", async ({ page }) => {
        await openDemo(page, "/spending/transactions");
        const rows = await page.evaluate(() =>
          [...document.querySelectorAll(".tx-block")].slice(0, 40).map((block) => {
            const main = block.querySelector(".tx-main") as HTMLElement;
            const category = main.children[1] as HTMLElement;
            const name = block.querySelector(".merchant-name") as HTMLElement;
            const amount = main.children[2] as HTMLElement;
            const c = category.getBoundingClientRect();
            return {
              shown: c.width > 0 && getComputedStyle(category).display !== "none",
              belowName: c.top >= name.getBoundingClientRect().bottom - 1,
              belowAmount: c.top > amount.getBoundingClientRect().top,
              text: (category.textContent ?? "").trim(),
            };
          }),
        );
        expect(rows.length).toBeGreaterThan(10);
        for (const r of rows) {
          expect(r.shown).toBe(true);
          expect(r.belowName).toBe(true);
          expect(r.belowAmount).toBe(true);
          expect(r.text).not.toBe("");
        }
      });

      test("a pending row carries a visible tag and no dimming", async ({ page }) => {
        await openDemo(page, "/spending/transactions");
        const row = page.locator('[data-tx-id="t-transit-refund"]');
        const tag = row.locator(".tag", { hasText: "Pending" });
        await expect(tag).toBeVisible();
        await expect(row.locator(".sr", { hasText: "Pending" })).toHaveCount(0);
        const name = await row.locator(".merchant-name").boundingBox();
        const at = await tag.boundingBox();
        expect((at?.y ?? 0) >= (name?.y ?? 0) + (name?.height ?? 0) - 1).toBe(true);
        const lowest = () =>
          row.evaluate((el) => {
            let min = 1;
            for (let n: Element | null = el; n; n = n.parentElement)
              min = Math.min(min, Number(getComputedStyle(n).opacity));
            for (const n of el.querySelectorAll(".tx-main"))
              min = Math.min(min, Number(getComputedStyle(n).opacity));
            return min;
          });
        await expect.poll(lowest).toBe(1);
      });

      test("Against avg month labels each row's numbers", async ({ page }) => {
        await openDemo(page, "/budget");
        await page.getByRole("button", { name: "Against avg month", exact: true }).click();
        const rows = page.locator(".plan-row").filter({ has: page.locator("td[data-label]") });
        await expect(rows.first()).toBeVisible();
        const labels = await rows
          .first()
          .locator("td[data-label]")
          .evaluateAll((tds) => tds.map((td) => td.getAttribute("data-label")));
        expect(labels).toContain("Spent");
        expect(labels.some((l) => l === "Avg to date" || l === "Avg month")).toBe(true);
        const shown = await rows
          .first()
          .locator("td[data-label]")
          .first()
          .evaluate((td) => getComputedStyle(td, "::before").content);
        expect(shown).not.toBe("none");
      });

      test("Budget headline figures are 17 px and weight 600", async ({ page }) => {
        await openDemo(page, "/budget");
        for (const mode of ["Against plan", "Against avg month"]) {
          await page.getByRole("button", { name: mode, exact: true }).click();
          const values = page.locator(".tiles.plan .value");
          await expect(values.first()).toBeVisible();
          const styles = await values.evaluateAll((els) =>
            els.map((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight]),
          );
          for (const s of styles) expect(s).toEqual(["17px", "600"]);
        }
      });

      test("the filter row's menus pass the 44 px cross test", async ({ page }) => {
        await openDemo(page, "/spending/transactions");
        const bad = await page.evaluate(() => {
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>(
            ".filters-block .menu-trigger, .filters-block .btn, .filters-block button.chip",
          )) {
            const r = el.getBoundingClientRect();
            if (r.width === 0) continue;
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            for (const [x, y] of [
              [cx, cy - 21],
              [cx, cy + 21],
              [cx - 21, cy],
              [cx + 21, cy],
            ]) {
              const hit = document.elementFromPoint(x as number, y as number);
              if (!hit || !(el === hit || el.contains(hit)))
                out.push(`${el.textContent?.trim()} ${x},${y}`);
            }
          }
          return out;
        });
        expect(bad).toEqual([]);
      });

      test("the category keeps its full name when a row has three tags", async ({ page }) => {
        await openDemo(page, "/spending/transactions");
        await page
          .locator(".tx-block", { hasText: "Harbor Ramen Group" })
          .first()
          .locator("[data-tx-open]")
          .click();
        await addTags(page, HARBOR_TAGS);
        await page.locator(".drawer").getByRole("button", { name: "Close details" }).click();
        const category = page
          .locator(".tx-block", { hasText: "Harbor Ramen Group" })
          .first()
          .locator(".tx-main > :nth-child(2)");
        const dims = await category.evaluate((el) => ({ c: el.clientWidth, s: el.scrollWidth }));
        expect(dims.c).toBe(dims.s);
      });

      test("the Pending tag never shrinks when tags share line 2", async ({ page }) => {
        await openSheet(page, "t-transit-refund");
        await addTags(page, HARBOR_TAGS);
        await page.locator(".drawer").getByRole("button", { name: "Close details" }).click();
        const tag = page
          .locator('[data-tx-id="t-transit-refund"]')
          .locator(".tag", { hasText: "Pending" });
        const dims = await tag.evaluate((el) => ({ c: el.clientWidth, s: el.scrollWidth }));
        expect(dims.c).toBe(dims.s);
      });

      test("every Settings tab fits without scrolling", async ({ page }) => {
        await openDemo(page, "/settings/categories");
        const tabs = page.locator("nav.segmented a");
        expect(await tabs.count()).toBe(7);
        const search = (await page.getByRole("button", { name: "Search" }).boundingBox()) as {
          x: number;
          y: number;
          width: number;
          height: number;
        };
        for (const tab of await tabs.all()) {
          const box = (await tab.boundingBox()) as typeof search;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(size.width);
          expect(box.height).toBeGreaterThanOrEqual(44);
          const overlaps =
            box.x < search.x + search.width &&
            box.x + box.width > search.x &&
            box.y < search.y + search.height &&
            box.y + box.height > search.y;
          expect(overlaps).toBe(false);
        }
        const fits = await page
          .locator("nav.segmented")
          .evaluate((el) => el.scrollWidth === el.clientWidth);
        expect(fits).toBe(true);
      });

      test("tap targets pass the 44 px cross test on every route", async ({ page }) => {
        test.setTimeout(240_000);
        const failures: string[] = [];
        const routes = [
          "/spending/transactions",
          "/review",
          "/budget",
          "/wealth",
          "/settings/categories",
          "/settings/rules",
          "/settings/connections",
          "/settings/activity",
          "/settings/display",
          "/settings/agents",
          "/settings/data",
        ];
        for (const route of routes) {
          await openDemo(page, route);
          for (const f of await scanRoute(page)) failures.push(`${route} ${f}`);
        }
        await openDemo(page, "/budget");
        await page.getByRole("button", { name: "Against avg month", exact: true }).click();
        for (const f of await scanRoute(page)) failures.push(`/budget avg ${f}`);
        expect(failures).toEqual([]);
      });

      test("tap targets pass in the open states", async ({ page }) => {
        test.setTimeout(120_000);
        const failures: string[] = [];
        await openSheet(page);
        for (const f of await scanLayer(page, ".drawer")) failures.push(`sheet ${f}`);
        await page.goto("about:blank");
        await openDemo(page, "/settings/categories");
        await page.locator(".cat-open").first().click();
        await page.locator(".drawer").waitFor();
        for (const f of await scanLayer(page, ".drawer")) failures.push(`category ${f}`);
        await page.goto("about:blank");
        await openDemo(page, "/spending/transactions");
        await page.getByRole("button", { name: "Search" }).click();
        await page.locator('[data-layer="palette"]').waitFor();
        for (const f of await scanLayer(page, '[data-layer="palette"]'))
          failures.push(`palette ${f}`);
        await page.goto("about:blank");
        await openDemo(page, "/spending/transactions");
        await page.getByRole("button", { name: /More filters/ }).click();
        await page.locator('.filters-block .reveal[data-open="true"]').waitFor();
        await animationsDone(page, ".filters-block");
        for (const f of await scanRoute(page)) failures.push(`filters ${f}`);
        await page.locator(".filters-block .menu-trigger").first().click();
        await page.locator(".menu-popover").waitFor();
        for (const f of await scanLayer(page, ".menu-popover")) failures.push(`select ${f}`);
        expect(failures).toEqual([]);
      });

      test("text inputs are 16 px or larger", async ({ page }) => {
        const small: string[] = [];
        const note = async (where: string) => {
          for (const f of await smallFonts(page)) small.push(`${where} ${f.what} ${f.size}`);
        };
        await openSheet(page);
        await note("sheet");
        await openDemo(page, "/spending/transactions");
        await note("transactions");
        await page.getByRole("button", { name: /More filters/ }).click();
        await note("filters");
        for (const route of ["/budget", "/wealth", "/settings/rules", "/settings/agents"]) {
          await openDemo(page, route);
          await note(route);
        }
        await openDemo(page, "/settings/categories");
        await page.locator(".cat-open").first().click();
        await page.locator(".drawer").waitFor();
        await note("category");
        expect(small).toEqual([]);
      });

      test("Tab and Shift+Tab stay inside the sheet, the category drawer and the palette", async ({
        page,
      }) => {
        test.setTimeout(240_000);
        const cycle = async (selector: string) => {
          for (const key of ["Tab", "Shift+Tab"]) {
            for (let i = 0; i < 40; i++) {
              await page.keyboard.press(key);
              expect(await insideLayer(page, selector), `${selector} ${key} ${i}`).toBe(true);
            }
          }
        };
        await openSheet(page);
        await cycle(".drawer");
        await page.keyboard.press("Escape");
        await expect(page.locator(".drawer")).toHaveCount(0);
        await openDemo(page, "/settings/categories");
        await page.locator(".cat-open").first().click();
        await page.locator(".drawer").waitFor();
        await cycle(".drawer");
        await openDemo(page, "/spending/transactions");
        await page.getByRole("button", { name: "Search" }).click();
        await page.locator('[data-layer="palette"]').waitFor();
        await cycle('[data-layer="palette"]');
      });

      test("Tab closes a Select popover and lands on its trigger, in the sheet too", async ({
        page,
      }) => {
        await openDemo(page, "/spending/transactions");
        const trigger = page.locator(".filters-block .menu-trigger").first();
        await trigger.click();
        await page.locator(".menu-popover").waitFor();
        await page.keyboard.press("Tab");
        await expect(page.locator(".menu-popover")).toHaveCount(0);
        expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);
        await trigger.click();
        await page.locator(".menu-popover").waitFor();
        await page.keyboard.press("Shift+Tab");
        await expect(page.locator(".menu-popover")).toHaveCount(0);
        expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);

        await openSheet(page);
        const inSheet = page.locator(".drawer .menu-trigger").first();
        await inSheet.click();
        await page.locator(".drawer .menu-popover").waitFor();
        await page.keyboard.press("Tab");
        await expect(page.locator(".menu-popover")).toHaveCount(0);
        expect(await inSheet.evaluate((el) => el === document.activeElement)).toBe(true);
        expect(await insideLayer(page, ".drawer")).toBe(true);
      });

      test("a tap on the Spending chart keeps the readout until a tap outside", async ({
        page,
      }) => {
        await openDemo(page, "/spending");
        const plot = page.locator(".spend-plot");
        await plot.scrollIntoViewIfNeeded();
        const box = (await plot.boundingBox()) as {
          x: number;
          y: number;
          width: number;
          height: number;
        };
        await page.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height / 2);
        const tip = page.locator(".spend-tip");
        await expect(tip).toBeVisible({ timeout: 100 });
        const date = await tip.locator(".spend-tip-date").textContent();
        expect(date).not.toBe("");
        await page.waitForTimeout(1000);
        await expect(tip).toBeVisible();
        await page.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height / 2);
        await expect(tip).toHaveCount(0);
        await page.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height / 2);
        await expect(tip).toBeVisible();
        await page.locator("main h1").first().tap();
        await expect(tip).toHaveCount(0, { timeout: 300 });
      });

      test("the day list shows a visible Pending tag with no dimming", async ({ page }) => {
        await openDemo(page, "/spending");
        await page.locator(".cal-day.today").click();
        const list = page.getByRole("region", { name: "Selected day" });
        const row = list.locator(".tx-link.pending").first();
        await expect(row.locator(".tag", { hasText: "Pending" })).toBeVisible();
        await expect(row.locator(".sr", { hasText: "Pending" })).toHaveCount(0);
        const opacity = await row
          .locator("> *")
          .evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));
        expect(Math.min(...opacity)).toBe(1);
      });
    });
  }
};
