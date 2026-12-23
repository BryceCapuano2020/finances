import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

// Smoke: every route and room of the demo build at three widths.
// The suite lives here. smoke.e2e.ts runs it in Chromium, smoke-webkit.e2e.ts in WebKit.

const WIDTHS = [390, 768, 1440] as const;

const ROUTES = [
  "/spending",
  "/spending?view=cashflow",
  "/spending/transactions",
  "/spending/category/Restaurants",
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

const watch = (page: Page) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => problems.push(`failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => r.status() >= 500 && problems.push(`${r.status()}: ${r.url()}`));
  return problems;
};

const LAYOUT_SCAN = `
  const out = [];
  const name = (el) => el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : "") + " " + (el.textContent || "").trim().slice(0, 24);
  const doc = document.documentElement;
  if (doc.scrollWidth > window.innerWidth) out.push("page scrolls sideways by " + (doc.scrollWidth - window.innerWidth));
  const scrollers = (el) => el.closest("[data-scroll-x], .sr, .sankey");
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none") continue;
    if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    if (scrollers(el)) continue;
    if (r.width > window.innerWidth + 1) out.push("wider than viewport: " + name(el));
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (ownText && cs.overflow !== "visible" && cs.textOverflow !== "ellipsis") {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        out.push("text clipped: " + name(el));
    }
  }
  return out;
`;

const TAP_SCAN = `
  const out = [];
  const sel = 'a[href], button, select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, summary, [role="button"], [role="tab"]';
  const reach = (el, cx, cy, dx, dy) => {
    let n = 0;
    while (n < 60) {
      const hit = document.elementFromPoint(cx + dx * (n + 1), cy + dy * (n + 1));
      if (!hit || !el.contains(hit)) break;
      n++;
    }
    return n;
  };
  for (const el of document.querySelectorAll(sel)) {
    if (el.disabled || el.closest(".sankey, svg, .sr")) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden") continue;
    if (cs.display === "inline" && el.closest("p, li, span, label")) continue;
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (cy < 0 || cy > window.innerHeight || !el.contains(document.elementFromPoint(cx, cy))) continue;
    const h = reach(el, cx, cy, 0, -1) + reach(el, cx, cy, 0, 1) + 1;
    const w = reach(el, cx, cy, -1, 0) + reach(el, cx, cy, 1, 0) + 1;
    if (h < 43 || w < 43)
      out.push("small tap target " + w + "x" + h + ": " + (el.getAttribute("aria-label") || el.textContent || el.className).trim().slice(0, 30));
  }
  window.scrollTo(0, 0);
  return out;
`;

const FIGURE_SCAN = `
  const out = [];
  for (const el of document.querySelectorAll(".value, .hero-number, .obj-figure .value")) {
    if (el.getClientRects().length === 0) continue;
    const size = Number.parseFloat(getComputedStyle(el).fontSize);
    if (size > 17) out.push("headline figure " + size + "px: " + (el.textContent || "").trim().slice(0, 20));
  }
  return out;
`;

const scan = (page: Page, body: string): Promise<string[]> =>
  page.evaluate(`(() => { ${body} })()`) as Promise<string[]>;

export const defineSmokeTests = (browserName: string) => {
  for (const width of WIDTHS) {
    test.describe(`smoke ${browserName} at ${width}px`, () => {
      test.use({
        viewport: { width, height: width < 600 ? 844 : 900 },
        ...(width < 600 ? { hasTouch: true, isMobile: true } : {}),
      });

      for (const route of ROUTES) {
        test(`${route} is clean`, async ({ page }) => {
          const problems = watch(page);
          await openDemo(page, route);
          await page.waitForLoadState("networkidle");
          const found = [
            ...(await scan(page, LAYOUT_SCAN)),
            ...(await scan(page, FIGURE_SCAN)),
            ...(width < 600 ? await scan(page, TAP_SCAN) : []),
          ];
          expect([...problems, ...found]).toEqual([]);
        });
      }

      test("actions do something", async ({ page }) => {
        const problems = watch(page);

        // open panel
        await openDemo(page, "/spending/transactions");
        await page.locator(".tx-main").first().click();
        await expect(page.locator(".drawer")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".drawer")).toHaveCount(0);

        // mark reviewed
        const open = page.locator(".check-btn:not(.on)");
        const before = await open.count();
        await open.first().click();
        await expect(open).toHaveCount(before - 1);

        // search
        const search = page.getByRole("searchbox", { name: "Search" });
        await search.fill("Groceries");
        await expect(page.locator(".tx-block").first()).toBeVisible();
        await expect(page.locator(".tx-block").first()).toContainText("Groceries");
        await search.fill("");

        // filter
        const chip = page
          .locator(".chips")
          .getByRole("button", { name: "Big charges", exact: true });
        const all = await page.locator(".tx-row").count();
        await chip.click();
        await expect.poll(() => page.locator(".tx-row").count()).not.toBe(all);

        // palette open, recategorize and Undo
        await openDemo(page, "/spending/transactions");
        await page.keyboard.press("Control+k");
        const input = page.getByLabel("Search pages, merchants and actions");
        await expect(input).toBeVisible();
        await input.fill("recategorize corner market to restaurants");
        await input.press("Enter");
        const moved = page.getByText("Moved Corner Market to Restaurants");
        await expect(moved).toBeVisible();
        await page.getByRole("button", { name: "Undo" }).click();
        await expect(moved).toHaveCount(0);

        // budget edit and Undo
        await openDemo(page, "/budget");
        await page.getByRole("button", { name: "Against plan", exact: true }).click();
        const cell = page
          .locator('section.card[aria-label="Flexible"] tbody tr')
          .filter({ hasText: "Groceries" })
          .getByRole("button", { name: /plan for Groceries/ });
        const label = await cell.innerText();
        await cell.click();
        await page.keyboard.type("0");
        await page.keyboard.press("Enter");
        await expect(page.getByRole("status")).toContainText("Groceries plan cleared");
        await page.getByRole("button", { name: "Undo" }).click();
        await expect(cell).toHaveText(label);

        // rule preview
        await openDemo(page, "/settings/rules");
        await page.locator("[data-rule='rule2'] .rule-open").click();
        await expect(page.locator(".rule-preview .rule-preview-count")).toContainText(
          "transaction",
        );

        expect(problems).toEqual([]);
      });
    });
  }
};
