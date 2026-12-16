import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const open = (page: Page) => openDemo(page, "/spending?view=cashflow");
const node = (page: Page, id: string) => page.locator(`.sankey-node[data-id="${id}"]`);
const tile = (page: Page, label: string) =>
  label === "Saved"
    ? page.locator(".hero-lead .hero-number")
    : page.locator(".hero-stats .hero-fig").filter({ hasText: label }).locator(".value");

test.describe("cash flow round 7", () => {
  test("Spent matches the Overview total", async ({ page }) => {
    await open(page);
    const spent = ((await tile(page, "Spent").textContent()) ?? "").trim();
    await openDemo(page, "/spending");
    await expect(page.locator(".breakdown .total")).toContainText(spent);
  });

  test("the plan slider range stays put while it moves", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:groceries").click();
    const slider = page.getByRole("slider", { name: "Plan for Groceries" });
    const max = await slider.getAttribute("max");
    await slider.focus();
    for (let i = 0; i < 4; i += 1) await slider.press("ArrowRight");
    await slider.press("End");
    expect(await slider.getAttribute("max")).toBe(max);
  });

  test("a net-in node has no plan and no apply", async ({ page }) => {
    await open(page);
    await node(page, "in:transit").click();
    const panel = page.getByRole("complementary", { name: /detail/ });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("slider")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Apply to budget" })).toHaveCount(0);
  });

  test("a plan is marked and clears when the panel closes", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:groceries").click();
    const panel = page.getByRole("complementary", { name: "Groceries detail" });
    await panel.getByRole("slider").press("ArrowRight");
    await expect(page.locator(".flow-plan-tag")).toHaveText("Plan");
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(page.locator(".flow-plan-tag")).toHaveCount(0);
  });

  test("the panel takes focus, Escape closes it and focus returns to the node", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:groceries").click();
    const panel = page.getByRole("complementary", { name: "Groceries detail" });
    await expect(panel.getByRole("heading", { name: "Groceries" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(node(page, "cat:groceries")).toBeFocused();
  });

  test("opening the panel leaves the chart where it is", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    const size = async () => {
      const box = await page.locator(".sankey").boundingBox();
      return [box?.width, box?.height];
    };
    const before = await size();
    const hub = (await node(page, "inc:paycheck").boundingBox())?.x;
    await node(page, "cat:groceries").click();
    await expect(page.getByRole("complementary", { name: "Groceries detail" })).toBeVisible();
    expect(await size()).toEqual(before);
    expect((await node(page, "inc:paycheck").boundingBox())?.x).toBe(hub);
  });

  test("opening a group keeps the columns and the chart in place", async ({ page }) => {
    await open(page);
    const top = () =>
      page.locator(".sankey").evaluate((el) => el.getBoundingClientRect().y + window.scrollY);
    let topBefore = await top();
    await expect(async () => {
      const last = topBefore;
      topBefore = await top();
      expect(topBefore).toBe(last);
    }).toPass();
    const before = (await node(page, "inc:paycheck").boundingBox())?.x;
    await node(page, "group:Food").click();
    await expect(node(page, "cat:groceries")).toBeVisible();
    expect(
      Math.abs(((await node(page, "inc:paycheck").boundingBox())?.x ?? 0) - (before ?? 0)),
    ).toBeLessThan(4);
    expect(Math.abs((await top()) - topBefore)).toBeLessThan(4);
    await expect(page.getByRole("navigation", { name: "Open groups" })).toHaveCount(0);
  });

  test("Groups and Categories reflect the open groups", async ({ page }) => {
    await open(page);
    const groups = page.getByRole("button", { name: "Groups", exact: true });
    const categories = page.getByRole("button", { name: "Categories" });
    await expect(groups).toHaveAttribute("aria-pressed", "true");
    await node(page, "group:Food").click();
    await expect(groups).toHaveAttribute("aria-pressed", "false");
    await expect(categories).toHaveAttribute("aria-pressed", "false");
    await categories.click();
    await expect(categories).toHaveAttribute("aria-pressed", "true");
    await node(page, "group:Food").click();
    await expect(node(page, "group:Housing")).toHaveAttribute("aria-expanded", "true");
    await expect(node(page, "group:Food")).toHaveAttribute("aria-expanded", "false");
  });

  test("hiding the group of the picked category closes its panel", async ({ page }) => {
    await open(page);
    await node(page, "group:Food").click();
    await node(page, "cat:groceries").click();
    await expect(page.getByRole("complementary", { name: "Groceries detail" })).toBeVisible();
    await node(page, "group:Food").click();
    await expect(page.getByRole("complementary")).toHaveCount(0);
  });

  test("only openable nodes are tab stops and the chart has no tree roles", async ({ page }) => {
    await open(page);
    await expect(page.locator("[role=tree], [role=treeitem]")).toHaveCount(0);
    await expect(node(page, "saved")).not.toHaveAttribute("tabindex", /.*/);
    await expect(node(page, "group:Food")).toHaveAttribute("tabindex", "0");
  });

  test("income nodes open a panel with their deposits", async ({ page }) => {
    await open(page);
    await node(page, "inc:paycheck").click();
    const panel = page.getByRole("complementary", { name: "Paychecks detail" });
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("tx-count")).not.toHaveText("0");
  });

  test("table rows open the panel and each category sits under its group", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await page.getByRole("button", { name: "Table" }).click();
    const names = await page.locator(".flow-table tbody th").allInnerTexts();
    expect(names.indexOf("Groceries")).toBeGreaterThan(names.indexOf("Food"));
    expect(names.indexOf("Groceries")).toBeLessThan(names.indexOf("Saved"));
    expect(names.at(-1)).toBe("Saved");
    expect(names.indexOf("Rent")).toBeLessThan(names.indexOf("Saved"));
    await page.getByRole("button", { name: "Groceries", exact: true }).click();
    await expect(page.getByRole("complementary", { name: "Groceries detail" })).toBeVisible();
  });

  test("the panel lists a Venmo row by the person with the memo and the Venmo mark", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await page.locator(".sankey-node[data-id$=':restaurants']").click();
    const row = page.locator(".flow-tx li").filter({ hasText: "Riley Chen" });
    await expect(row.locator(".merchant-name")).toHaveText("Riley Chen");
    await expect(row).not.toContainText("Venmo");
    await expect(row.locator(".venmo-mark")).toHaveCount(1);
    const others = page.locator(".flow-tx li").filter({ hasNotText: "Riley Chen" }).first();
    const height = async (el: typeof row) => (await el.boundingBox())?.height;
    expect(await height(row)).toBe(await height(others));
    const nameX = async (el: typeof row) => (await el.locator(".merchant-name").boundingBox())?.x;
    expect(await nameX(row)).toBe(await nameX(others));
  });

  test("an empty period shows dashes in both saving tiles and disables the view controls", async ({
    page,
  }) => {
    await openDemo(page, "/spending?view=cashflow&p=year:2031-01-01");
    await expect(tile(page, "Saved")).toHaveText("-");
    await expect(tile(page, "Saving rate")).toHaveText("-");
    await expect(page.getByRole("button", { name: "Table" })).toBeDisabled();
    await expect(page.getByText("No cash flow in this range.")).toHaveCount(0);
  });

  test("the panel survives opening a transaction and closing it", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:groceries").click();
    await page
      .getByRole("complementary", { name: "Groceries detail" })
      .locator(".flow-tx li [data-tx-open]")
      .first()
      .click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.getByRole("complementary", { name: "Groceries detail" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Categories" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("hover tooltips stay inside the window and name the ribbon they describe", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    const link = page.locator(".sankey-link[data-source='hub'][data-target='group:Housing']");
    await link.scrollIntoViewIfNeeded();
    const box = await link.boundingBox();
    if (!box) throw new Error("no ribbon");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    const tip = page.getByRole("tooltip");
    await expect(tip).toContainText("Money in to Housing");
    const t = await tip.boundingBox();
    expect(t && t.x + t.width <= (page.viewportSize()?.width ?? 0)).toBe(true);
  });

  test("the control bar uses one pill style and names the projection group", async ({ page }) => {
    await open(page);
    const heights = await page
      .locator(".flow-bar .segmented button")
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    await expect(page.getByRole("group", { name: "Projection" })).toBeVisible();
    await expect(page.locator(".flow-bar").getByRole("group", { name: "Period" })).toHaveCount(0);
  });

  test("compare tints spending above average in a neutral tone, never red", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await page.getByRole("button", { name: "Compare to avg month" }).click();
    await expect(page.locator(".sankey-chip.over").first()).toBeVisible();
    const fill = await page
      .locator(".sankey-chip.over")
      .first()
      .evaluate((e) => getComputedStyle(e).fill);
    expect(fill).not.toBe("rgb(196, 53, 43)");
  });
});

for (const width of [390, 375]) {
  test.describe(`sankey labels at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("Categories labels are whole, inside the chart and never overlap", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Categories" }).click();
      await expect(node(page, "cat:groceries")).toBeVisible();
      const report = await page.evaluate(() => {
        const names = [...document.querySelectorAll(".sankey-node")]
          .map((el) => el.getAttribute("aria-label") ?? "")
          .join("|");
        const wrap = document.querySelector(".sankey-wrap")?.getBoundingClientRect();
        const boxes = [...document.querySelectorAll(".sankey-label, .sankey-value")].map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: el.textContent ?? "",
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          };
        });
        const overlaps = boxes.flatMap((a, i) =>
          boxes
            .slice(i + 1)
            .filter(
              (b) =>
                a.left < b.right - 1 &&
                b.left < a.right - 1 &&
                a.top < b.bottom - 1 &&
                b.top < a.bottom - 1,
            )
            .map((b) => `${a.text} / ${b.text}`),
        );
        const outside = boxes.filter((b) => b.right > (wrap?.right ?? 0)).map((b) => b.text);
        return {
          overlaps,
          outside,
          clipped: boxes.filter((b) => b.text.includes("…")).map((b) => b.text),
          addedHyphens: boxes
            .filter((b) => b.text.includes("-") && !names.includes(b.text))
            .map((b) => b.text),
          texts: boxes.map((b) => b.text),
        };
      });
      expect(report.overlaps).toEqual([]);
      expect(report.outside).toEqual([]);
      expect(report.clipped).toEqual([]);
      expect(report.addedHyphens).toEqual([]);
      for (const whole of ["Paychecks", "Uncategorized", "Lifestyle"])
        expect(report.texts).toContain(whole);
    });
  });
}
