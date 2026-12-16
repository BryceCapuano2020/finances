import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const tx = (
  id: string,
  categoryId: string | null,
  amountCents: number,
  date: string,
  over = {},
) => ({
  id,
  accountId: "checking",
  date,
  amountCents,
  merchant: "Corner Cafe",
  rawDescription: "CORNER CAFE",
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

const venmo = { accountId: "venmo", merchant: "Jordan Lee", rawDescription: "" };

const messySnapshot = () => ({
  ...demoSnapshot(),
  accounts: [
    ...demoSnapshot().accounts,
    {
      ...demoSnapshot().accounts[0],
      id: "venmo",
      name: "Personal Profile",
      institution: "Venmo - Personal",
    },
  ],
  transactions: [
    tx("p1", "paycheck", 400000, "2030-12-02", { merchant: "Northwind Payroll" }),
    tx("r1", "rent", -150000, "2030-12-01", { merchant: "Maple Property Mgmt" }),
    tx("d1", "restaurants", -10000, "2030-12-03"),
    tx("d2", "restaurants", 7000, "2030-12-05", venmo),
    tx("d3", "restaurants", 7000, "2030-12-06", { ...venmo, merchant: "Sam Poe" }),
    tx("g1", "groceries", -30000, "2030-12-04", { merchant: "Market Hall" }),
    tx("g2", "groceries", -8000, "2030-12-08", { merchant: "Green Grocer" }),
    tx("o1", "shopping", -4000, "2030-12-07", { merchant: "Outfitters" }),
    tx("h1", "groceries", -20000, "2030-11-04", { merchant: "Market Hall" }),
    tx("h2", "groceries", -20000, "2030-10-04", { merchant: "Market Hall" }),
    tx("h3", "shopping", -9000, "2030-11-12", { merchant: "Outfitters" }),
    tx("h4", "shopping", -9000, "2030-10-12", { merchant: "Outfitters" }),
  ],
  recurring: [
    {
      id: "gym",
      merchant: "Ironworks Gym",
      cadence: "monthly",
      amountCents: -13000,
      accountId: "checking",
      categoryId: "gym",
      lastDate: "2030-11-15",
      nextDate: "2030-12-15",
    },
  ],
});

const open = (page: Page) =>
  openLive(page, "/plan/cash-flow", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(messySnapshot()) }),
  });

const node = (page: Page, id: string) => page.locator(`.sankey-node[data-id="${id}"]`);

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`sankey at ${size.width}px`, () => {
    test.use({ viewport: size });

    test("names the center Money in and shows a net-positive category on the left as net in", async ({
      page,
    }) => {
      await open(page);
      await expect(node(page, "hub")).toHaveAttribute("aria-label", /Money in/);
      const netIn = node(page, "in:restaurants");
      await expect(netIn).toHaveAttribute("aria-label", /Restaurants net in \+\$40/);
      await expect(page.locator('.sankey-node[data-id="inc:paycheck"]')).toHaveAttribute(
        "aria-label",
        /Paychecks/,
      );
      await expect(page.locator(".sankey-node[data-kind='income']")).toHaveCount(1);
    });

    test("Spent is the chart's spending net of net-in refunds", async ({ page }) => {
      await open(page);
      const spent = (
        await page
          .locator(".hero-stats .hero-fig")
          .filter({ hasText: "Spent" })
          .locator(".value")
          .innerText()
      ).trim();
      await page.getByRole("button", { name: "Table" }).click();
      const total = await page
        .locator(".flow-table tbody tr:not(.child)")
        .evaluateAll((rows) =>
          rows
            .filter(
              (r) =>
                r.querySelector("th")?.textContent !== "Saved" &&
                !r.textContent?.includes("net in") &&
                r.querySelector("th")?.textContent !== "Paychecks",
            )
            .map((r) =>
              Number((r.querySelectorAll("td")[0]?.textContent ?? "").replace(/[$,]/g, "")),
            ),
        );
      const netIn = await page
        .locator(".flow-table tbody tr:not(.child)")
        .filter({ hasText: "net in" })
        .evaluateAll((rows) =>
          rows.map((r) =>
            Number((r.querySelectorAll("td")[0]?.textContent ?? "").replace(/[\u2212+$,]/g, "")),
          ),
        );
      const groupsTotal = total.reduce((s, n) => s + n, 0) - netIn.reduce((s, n) => s + n, 0);
      expect(`$${groupsTotal.toLocaleString("en-US")}`).toBe(spent);
    });

    test("hovering a category lights its path and dims the rest", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Categories" }).click();
      await node(page, "cat:groceries").hover();
      const through = "hub";
      const opacity = async (source: string, target: string) =>
        Number(
          await page
            .locator(`.sankey-link[data-source="${source}"][data-target="${target}"]`)
            .getAttribute("fill-opacity"),
        );
      await expect.poll(() => opacity("group:Food", "cat:groceries")).toBeGreaterThan(0.3);
      expect(await opacity(through, "group:Food")).toBeGreaterThan(0.3);
      expect(await opacity(through, "group:Housing")).toBeLessThan(0.1);
      await expect(page.getByRole("tooltip")).toContainText("Share of income");
      await expect(page.getByRole("tooltip")).toContainText("Amount");
    });

    test("opens a group in place, steps back with the breadcrumb and switches level", async ({
      page,
    }) => {
      await open(page);
      await expect(node(page, "cat:groceries")).toHaveCount(0);
      await node(page, "group:Food").click();
      await expect(node(page, "cat:groceries")).toBeVisible();
      await expect(node(page, "cat:rent")).toHaveCount(0);
      await node(page, "group:Food").click();
      await expect(node(page, "cat:groceries")).toHaveCount(0);
      await page.getByRole("button", { name: "Categories" }).click();
      await expect(node(page, "cat:rent")).toBeVisible();
      await page.getByRole("button", { name: "Groups" }).click();
      await expect(node(page, "cat:rent")).toHaveCount(0);
    });

    test("compare to avg month tints over and under bands and adds chips", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Categories" }).click();
      await page.getByRole("button", { name: "Compare to avg month" }).click();
      await expect(node(page, "cat:groceries")).toHaveAttribute("data-tone", "over");
      await expect(node(page, "cat:groceries").locator(".sankey-chip")).toContainText("+");
      await expect(page.locator(".sankey-link[data-target='cat:groceries']")).not.toHaveAttribute(
        "fill",
        "var(--caution)",
      );
      await page.getByRole("button", { name: "Compare to avg month" }).click();
      await expect(page.locator(".sankey-chip")).toHaveCount(0);
    });

    test("projected hatches the rest of the month from the forward calendar", async ({ page }) => {
      await open(page);
      await expect(page.locator("[data-projected]")).toHaveCount(0);
      await page.getByRole("button", { name: "Categories" }).click();
      await page.getByRole("button", { name: "Projected" }).click();
      await expect(page.locator("[data-projected]").first()).toBeVisible();
      await expect(node(page, "cat:gym")).toContainText("$130");
      await page.getByRole("button", { name: "So far" }).click();
      await expect(node(page, "cat:gym")).toHaveCount(0);
    });

    test("a category opens a panel with sorted transactions that open the editor and a plan that moves Saved", async ({
      page,
    }) => {
      await open(page);
      await page.getByRole("button", { name: "Categories" }).click();
      await node(page, "cat:groceries").click();
      const panel = page.getByRole("complementary", { name: "Groceries detail" });
      await expect(panel).toBeVisible();
      await expect(panel.getByText("Transactions", { exact: true })).toBeVisible();
      await expect(panel.getByTestId("tx-count")).toHaveText("2");
      await expect(panel.locator(".flow-tx small").first()).toHaveText("Dec 8");
      await expect(panel).not.toContainText(/\d{4}-\d{2}-\d{2}/);
      const merchants = () =>
        panel
          .locator(".flow-tx li .grow")
          .evaluateAll((els) => els.map((e) => e.firstChild?.textContent));
      await expect.poll(merchants).toEqual(["Green Grocer", "Market Hall"]);
      await panel.getByRole("button", { name: "Oldest" }).click();
      await expect.poll(merchants).toEqual(["Market Hall", "Green Grocer"]);
      await panel.getByRole("button", { name: "Biggest" }).click();
      await expect.poll(merchants).toEqual(["Market Hall", "Green Grocer"]);
      await panel.getByRole("button", { name: "Smallest" }).click();
      await expect.poll(merchants).toEqual(["Green Grocer", "Market Hall"]);

      const saved = panel.getByTestId("plan-saved");
      const before = await saved.innerText();
      const slider = panel.getByRole("slider", { name: "Plan for Groceries" });
      await slider.focus();
      await slider.press("ArrowRight");
      await slider.press("ArrowRight");
      await expect(saved).not.toHaveText(before);
      await expect(node(page, "cat:groceries")).toContainText("$");
      await panel.getByRole("button", { name: "Reset" }).click();
      await expect(saved).toHaveText(before);

      await panel.locator(".flow-tx li").first().locator("[data-tx-open]").click();
      await expect(page.locator(".drawer")).toBeVisible();
    });

    test("a net-in category opens its panel with the paybacks listed", async ({ page }) => {
      await open(page);
      await node(page, "in:restaurants").click();
      const panel = page.getByRole("complementary", { name: "Restaurants detail" });
      await expect(panel).toContainText("Net");
      await expect(panel.getByTestId("tx-count")).toHaveText("3");
      await expect(panel).toContainText("Jordan Lee");
      await expect(panel).toContainText("Sam Poe");
    });

    test("keyboard focus shows the same numbers as the table", async ({ page }) => {
      await open(page);
      await node(page, "group:Food").focus();
      await expect(page.getByRole("tooltip")).toContainText("Food");
      const label = await node(page, "group:Food").getAttribute("aria-label");
      await page.getByRole("button", { name: "Table" }).click();
      const row = page.locator(".flow-table tbody tr").filter({ hasText: "Food" }).first();
      const amount = await row.locator("td").first().innerText();
      expect(label).toContain(amount);
    });
  });
}

test("the demo cash flow opens and draws every column", async ({ page }) => {
  await openDemo(page, "/plan/cash-flow");
  await expect(node(page, "hub")).toHaveCount(1);
  await expect(node(page, "inc:paycheck")).toContainText("Paychecks");
  await expect(page.locator(".sankey-node[data-kind='group']").first()).toBeVisible();
  await expect(page.locator(".sankey-node[data-kind='saved']")).toBeVisible();
});

const LONG = "Home and garden improvement supplies";

test.describe("a very long category name", () => {
  const longSnapshot = (name = LONG) => {
    const snapshot = messySnapshot();
    return {
      ...snapshot,
      categories: snapshot.categories.map((c) => (c.id === "groceries" ? { ...c, name } : c)),
    };
  };
  const labelsFor = (page: Page) =>
    page.locator(".sankey-label").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const wrap = document.querySelector(".sankey-wrap")?.getBoundingClientRect();
        return { text: el.textContent ?? "", inside: r.right <= (wrap?.right ?? 0) + 0.5 };
      }),
    );
  const openLong = async (page: Page, name = LONG) => {
    await openLive(page, "/plan/cash-flow", {
      "GET /api/snapshot": (r) =>
        r.fulfill({ contentType: "application/json", body: JSON.stringify(longSnapshot(name)) }),
    });
    await page.getByRole("button", { name: "Categories" }).click();
    await expect(node(page, "cat:groceries")).toBeVisible();
  };

  test.describe("at 1440px", () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test("is cut with an ellipsis inside the chart", async ({ page }) => {
      await openLong(page);
      const long = (await labelsFor(page)).filter((l) => LONG.startsWith(l.text.replace("…", "")));
      expect(long.length).toBeGreaterThan(0);
      expect(long.every((l) => l.inside)).toBe(true);
      expect(long.some((l) => l.text.endsWith("…"))).toBe(true);
    });
  });

  const wordIn = (column: "first" | "middle" | "last", word: string) => {
    const snapshot = demoSnapshot();
    return {
      ...snapshot,
      categories: snapshot.categories.map((cat) =>
        column === "first" && cat.id === "paycheck"
          ? { ...cat, name: word }
          : column === "middle" && cat.group === "Food"
            ? { ...cat, group: word }
            : column === "last" && cat.id === "groceries"
              ? { ...cat, name: word }
              : cat,
      ),
    };
  };

  for (const width of [390, 375]) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 844 } });

      for (const column of ["first", "middle", "last"] as const) {
        for (const length of [34, 76]) {
          test(`a ${length} character word in the ${column} column ellipsizes alone`, async ({
            page,
          }) => {
            const word = `Q${"x".repeat(length - 1)}`;
            await openLive(page, "/plan/cash-flow", {
              "GET /api/snapshot": (r) =>
                r.fulfill({
                  contentType: "application/json",
                  body: JSON.stringify(wordIn(column, word)),
                }),
            });
            await page.getByRole("button", { name: "Categories" }).click();
            await expect(node(page, "cat:groceries")).toBeVisible();
            const texts = (await labelsFor(page)).map((l) => l.text);
            const others = texts.filter((t) => !t.startsWith("Q"));
            expect(others.filter((t) => t.includes("\u2026"))).toEqual([]);
            const whole = ["Housing", "Saved", "Rent", "Lifestyle", "Uncategorized"];
            if (column !== "first") whole.push("Paychecks");
            for (const text of whole) expect(texts).toContain(text);
            expect(texts.some((t) => t.startsWith("Q") && t.endsWith("\u2026"))).toBe(true);
            const lefts = await page
              .locator(".sankey-node rect:first-child")
              .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
            expect(Math.min(...lefts)).toBeGreaterThanOrEqual(0);
          });
        }
      }

      test("a long multi-word name keeps the other labels whole", async ({ page }) => {
        await openLong(page);
        const texts = (await labelsFor(page)).map((l) => l.text);
        for (const whole of ["Paychecks", "Food", "Rent"]) expect(texts).toContain(whole);
      });
    });
  }
});
