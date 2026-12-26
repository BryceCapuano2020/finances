import { expect, type Page, test } from "@playwright/test";
import type { Account, Snapshot, Transaction } from "../../../packages/core/src/domain.ts";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const dollars = (text: string): number => {
  const n = Number(text.replace(/[^0-9.]/g, ""));
  return text.trim().startsWith("+") ? -n : n;
};
const signedDollars = (text: string): number => {
  const n = Number(text.replace(/[^0-9.]/g, ""));
  return /^[-\u2212]/.test(text.trim()) ? -n : n;
};
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const tx = (id: string, date: string, cents: number, extra: Partial<Transaction> = {}) => ({
  id,
  accountId: "card1",
  date,
  amountCents: cents,
  merchant: `Synth ${id}`,
  rawDescription: `SYNTH ${id}`,
  categoryId: "groceries",
  notes: "",
  pending: false,
  reviewed: true,
  ...extra,
});

const live = (page: Page, route: string, edit: (s: Snapshot) => Snapshot) => {
  const snapshot = edit(demoSnapshot() as Snapshot);
  // Newest first, as the API answers.
  const rows = snapshot.transactions.toSorted((a, b) => b.date.localeCompare(a.date));
  return openLive(page, route, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot) }),
    "GET /api/transactions": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(rows) }),
  });
};

const againstPlan = async (page: Page) => {
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await expect(page.locator('section.card[aria-label="Flexible"]')).toBeVisible();
};

const planRow = (page: Page, card: string, name: string) =>
  page.locator(`section.card[aria-label="${card}"] tbody tr`).filter({ hasText: name });

const cell = (page: Page, card: string, name: string, label: string) =>
  planRow(page, card, name).locator(`[data-label="${label}"]`);

const aside = (page: Page, card: string) =>
  page.locator(`section.card[aria-label="${card}"] .card-head .aside`);

test.describe("numbers agree", () => {
  test("1: a rollover row shows Plan, Rollover, Spent and Left = plan + rollover - spent", async ({
    page,
  }) => {
    await openDemo(page, "/budget");
    await againstPlan(page);
    await expect(
      planRow(page, "Flexible", "Groceries").getByRole("button", {
        name: "Edit plan for Groceries",
      }),
    ).toHaveText("$450");
    await expect(cell(page, "Flexible", "Groceries", "Rollover")).toHaveText("+$40 rollover");
    await expect(cell(page, "Flexible", "Groceries", "Spent")).toHaveText("$161");
    await expect(cell(page, "Flexible", "Groceries", "Left")).toHaveText("$329");
  });

  test("1: a negative rollover goes over", async ({ page }) => {
    await live(page, "/budget", (s) => ({
      ...s,
      preferences: { ...s.preferences, planCompare: "plan" } as Snapshot["preferences"],
      budget: s.budget.map((l) =>
        l.month === "2026-12" && l.categoryId === "groceries"
          ? { ...l, plannedCents: 20_000, rolloverCents: -26_300 }
          : l,
      ),
      transactions: [
        ...s.transactions.filter((t) => !(t.categoryId === "groceries" && t.date >= "2026-12")),
        tx("big", "2026-12-02", -44_500),
      ],
    }));
    await expect(cell(page, "Flexible", "Groceries", "Rollover")).toHaveText("-$263 rollover");
    await expect(cell(page, "Flexible", "Groceries", "Left")).toHaveText("$508 over");
  });

  test("2 and 3: section headers and top figures are the sums of what is shown", async ({
    page,
  }) => {
    await openDemo(page, "/budget");
    await againstPlan(page);
    const flexible = page.locator('section.card[aria-label="Flexible"] tbody tr');
    const plans = await flexible.locator('td[data-label="Plan"] button').allInnerTexts();
    const spent = await flexible.locator('td[data-label="Spent"]').allInnerTexts();
    const header = await aside(page, "Flexible").innerText();
    const [x, y] = header.split(" of ").map(dollars);
    expect(y).toBe(sum(plans.map(dollars)));
    expect(Math.abs((x ?? 0) - sum(spent.map(dollars)))).toBeLessThanOrEqual(spent.length / 2);
    await expect(aside(page, "Flexible")).toHaveText("$476 of $1,495 planned");

    const heads = await page.locator("section.card .card-head .aside").allInnerTexts();
    const pairs = heads.map((h) => h.split(/ of | paid| planned/).filter(Boolean));
    const tile = async (label: string) =>
      dollars(
        await page
          .locator('section[aria-label="Budget pace"] .tile', { hasText: label })
          .locator(".num")
          .innerText(),
      );
    const spentSum = sum(pairs.map((p) => dollars(p[0] ?? "0")));
    const planSum = sum(pairs.map((p) => (p.length > 1 ? dollars(p[1] ?? "0") : 0)));
    const unusedByBills = 13;
    expect(await tile("Planned")).toBe(planSum + unusedByBills);
    expect(await tile("Spent")).toBe(spentSum);
    expect(await tile("Left")).toBe(planSum + unusedByBills - spentSum);
  });

  for (const mode of ["So far", "Projected"]) {
    test(`4 and 12: Cash flow ${mode} headline matches the chart and the table`, async ({
      page,
    }) => {
      await openDemo(page, "/spending?view=cashflow");
      await page.getByRole("button", { name: mode, exact: true }).click();
      const stat = async (label: string) =>
        label === "Saved"
          ? page.locator(".hero-top .hero-lead .hero-number").innerText()
          : page.locator(".hero-top .hero-fig", { hasText: label }).locator(".value").innerText();
      const income = dollars(await stat("Income"));
      const spent = dollars(await stat("Spent"));
      const saved = signedDollars(await stat("Saved"));
      const rate = Number((await stat("Saving rate")).replace("%", ""));
      await page.getByRole("button", { name: "Table", exact: true }).click();
      const rows = await page
        .locator(".flow-table tbody tr")
        .evaluateAll((trs) =>
          trs.map((tr) => [...tr.querySelectorAll("th, td")].map((c) => c.textContent?.trim())),
        );
      const value = (label: string) =>
        rows.filter((r) => r[0]?.startsWith(label)).map((r) => dollars(r[1] ?? "0"));
      expect(sum(value("Paycheck"))).toBe(income);
      expect(Math.abs(value("Saved")[0] ?? 0)).toBe(Math.abs(saved));
      expect(income - spent).toBe(saved);
      expect(rate).toBe(Math.round((saved / income) * 100));
      expect(rows.filter((r) => r[0] === "Money in" && dollars(r[1] ?? "0") === income)).toEqual(
        [],
      );
    });
  }

  test("5: future bills stay muted and apart from day spending", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(page.locator('.cal-day[data-date="2026-12-22"] .cal-amt')).toHaveClass(/muted/);
  });

  test("5: a calendar day is the sum of its rows, so days may differ from the Breakdown total", async ({
    page,
  }) => {
    await live(page, "/spending", (s) => ({
      ...s,
      transactions: [
        ...s.transactions.filter((t) => t.date < "2026-12" || t.date > "2026-12-31"),
        tx("d1", "2026-12-02", -1_050),
        tx("d2", "2026-12-03", -1_050),
        tx("d3", "2026-12-04", -1_050),
      ],
    }));
    await expect(page.locator("section.breakdown .total")).toHaveText("$32");
    await expect
      .poll(async () =>
        sum(
          (await page.locator(".cal-day:not(.future) .cal-amt:not(.muted)").allInnerTexts()).map(
            dollars,
          ),
        ),
      )
      .toBe(33);
  });

  test("6: editing a bill plan moves the row and the header at once, and persists", async ({
    page,
  }) => {
    await openDemo(page, "/budget");
    await againstPlan(page);
    const head = aside(page, "Bills");
    const [paid, total] = (await head.innerText()).split(" of ").map(dollars);
    const paidRows = await page
      .locator('section.card[aria-label="Bills"] tbody tr:has(.bill-paid) td[data-label="Amount"]')
      .allInnerTexts();
    expect(sum(paidRows.map(dollars))).toBe(paid);
    const bill = planRow(page, "Bills", "Streaming");
    await bill.getByRole("button", { name: "Edit plan for Streaming" }).click();
    await expect(page.getByLabel("Plan for Streaming")).toHaveValue("16");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("20");
    await page.keyboard.press("Enter");
    await expect(bill.getByRole("button", { name: "Edit plan for Streaming" })).toHaveText("$20");
    await expect(head.locator(".num")).toHaveText(
      `$${paid?.toLocaleString()} of $${((total ?? 0) + 4).toLocaleString()} paid`,
    );
    await page.reload();
    await page.locator("main h1").waitFor();
    await expect(
      planRow(page, "Bills", "Streaming").getByRole("button", { name: "Edit plan for Streaming" }),
    ).toHaveText("$20");
    await planRow(page, "Bills", "Streaming")
      .getByRole("button", { name: "Edit plan for Streaming" })
      .click();
    await expect(page.getByLabel("Plan for Streaming")).toHaveValue("20");
  });

  test("7: a payment far over the amount pays the bill and shows the full charge", async ({
    page,
  }) => {
    await live(page, "/budget", (s) => ({
      ...s,
      preferences: { ...s.preferences, planCompare: "plan" } as Snapshot["preferences"],
      transactions: s.transactions.map((t) =>
        t.categoryId === "gym" && t.date === "2026-12-03" ? { ...t, amountCents: -44_950 } : t,
      ),
    }));
    const gym = planRow(page, "Bills", "Gym");
    await expect(gym.locator(".bill-paid")).toHaveCount(1);
    await expect(gym.locator('td[data-label="Amount"]')).toHaveText("$450");
  });

  test("8: each row shows its own rounded amount and the day total is their sum", async ({
    page,
  }) => {
    await live(page, "/spending", (s) => ({
      ...s,
      transactions: [
        ...s.transactions.filter((t) => t.date !== "2026-12-04"),
        tx("a", "2026-12-04", -250),
        tx("b", "2026-12-04", -149),
        tx("c", "2026-12-04", -150),
      ],
    }));
    await page.locator('.cal-day[data-date="2026-12-04"]').click();
    const list = page.locator('section.day-list[aria-label="Selected day"]');
    await expect(list.locator(".total")).toHaveText("$6");
    await expect(page.locator('.cal-day[data-date="2026-12-04"] .cal-amt')).toHaveText("$6");
    await expect(list.locator("li", { hasText: "Synth a" }).locator(".num")).toHaveText("$3");
    await expect(list.locator("li", { hasText: "Synth b" }).locator(".num")).toHaveText("$1");
    await expect(list.locator("li", { hasText: "Synth c" }).locator(".num")).toHaveText("$2");
    const rows = await list.locator("li .num").allInnerTexts();
    expect(sum(rows.map(dollars))).toBe(dollars(await list.locator(".total").innerText()));
  });

  test("8: the visible rows of a Transactions day add up to its day total (#845)", async ({
    page,
  }) => {
    await live(page, "/transactions", (s) => ({
      ...s,
      transactions: [
        ...s.transactions.filter((t) => t.date !== "2026-12-04"),
        tx("a", "2026-12-04", -163),
        tx("b", "2026-12-04", -163),
        tx("c", "2026-12-04", -163),
      ],
    }));
    const day = page.locator('section[aria-label="2026-12-04"]');
    await expect(day.locator(".day-head .num")).toHaveText("$6");
    await expect(day.locator("button .num.r")).toHaveText(["$2", "$2", "$2"]);
    const rows = await day.locator("button .num.r").allTextContents();
    const [total = ""] = await day.locator(".day-head .num").allTextContents();
    expect(sum(rows.map(dollars))).toBe(dollars(total));
  });

  test("10: Uncategorized money in nets against Uncategorized spending in Plan and Breakdown", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    const breakdown = await page
      .locator('section.breakdown li[data-category="Uncategorized"] > .amount')
      .innerText();
    await openDemo(page, "/budget");
    await againstPlan(page);
    await expect(cell(page, "Unplanned", "Uncategorized", "Spent")).toHaveText(breakdown);
  });

  test("11: one account filter entry covers its Monarch and Plaid copies", async ({ page }) => {
    const copy: Account = {
      id: "monarch:card1",
      source: "monarch",
      externalId: "m-card1",
      name: "Card 1",
      institution: "Example Card Co",
      mask: "2001",
      type: "credit",
      subtype: "",
      balanceCents: 0,
      updatedAt: "2026-12-10T08:00:00Z",
    };
    const idle: Account = { ...copy, id: "idle", name: "Idle Card", mask: "9999" };
    await live(page, "/spending/transactions", (s) => ({
      ...s,
      accounts: [...s.accounts, copy, idle],
      transactions: [
        ...s.transactions,
        tx("moved", "2026-12-02", -1_200, { accountId: "monarch:card1", merchant: "Moved Row" }),
      ],
    }));
    const select = page.getByRole("button", { name: /^Account/ }).first();
    await select.click();
    const options = page.locator(".menu-popover").getByRole("button");
    await expect(options.filter({ hasText: /2001/ })).toHaveCount(1);
    await expect(options.filter({ hasText: /9999/ })).toHaveCount(0);
    await options.filter({ hasText: /2001/ }).click();
    await expect(page.getByText("Moved Row").first()).toBeVisible();
    await expect(page.getByText("Corner Market").first()).toBeVisible();
  });

  test("1: an unplanned category with spending shows Set and its amount over", async ({ page }) => {
    await live(page, "/budget", (s) => ({
      ...s,
      preferences: { ...s.preferences, planCompare: "plan" } as Snapshot["preferences"],
      budget: s.budget.map((l) =>
        l.month === "2026-12" && l.categoryId === "groceries"
          ? { ...l, plannedCents: 0, rolloverCents: 0 }
          : l,
      ),
      transactions: [
        ...s.transactions.filter((t) => !(t.categoryId === "groceries" && t.date >= "2026-12")),
        tx("small", "2026-12-02", -2_500),
      ],
    }));
    const row = planRow(page, "Unplanned", "Groceries");
    await expect(row.getByRole("button", { name: "Set plan for Groceries" })).toBeVisible();
    await expect(row.locator(".chip.neg")).toHaveText("$25 over");
  });

  for (const width of [1440, 390])
    for (const rollover of [-26_300, 193_800])
      test(`1: a ${rollover} cent rollover never overlaps the Left figure at ${width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await live(page, "/budget", (s) => ({
          ...s,
          preferences: { ...s.preferences, planCompare: "plan" } as Snapshot["preferences"],
          budget: s.budget.map((l) =>
            l.month === "2026-12" && l.categoryId === "groceries"
              ? { ...l, plannedCents: 20_000, rolloverCents: rollover }
              : l,
          ),
          transactions: [
            ...s.transactions.filter((t) => !(t.categoryId === "groceries" && t.date >= "2026-12")),
            tx("big", "2026-12-02", -44_500),
          ],
        }));
        const roll = await cell(page, "Flexible", "Groceries", "Rollover").boundingBox();
        const left = await planRow(page, "Flexible", "Groceries").evaluate((tr) => {
          const range = document.createRange();
          range.selectNodeContents(tr.querySelector('td[data-label="Left"]') as Node);
          const r = range.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        });
        expect(roll).toBeTruthy();
        if (!roll) return;
        const apart =
          roll.x + roll.width <= left.x ||
          left.x + left.width <= roll.x ||
          roll.y + roll.height <= left.y ||
          left.y + left.height <= roll.y;
        expect(apart, "the rollover overlaps Left").toBe(true);
        await page.screenshot({
          path: `test-results/shots/numbers-agree/after/rollover-${rollover}-${width}.png`,
          fullPage: true,
        });
      });

  test("8: search shows money in with its plus, like every other view", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("Control+k");
    await page.getByLabel("Search pages, merchants and actions").fill("Sam Rivera");
    await expect(
      page.locator(".palette-list .menu-option", { hasText: /Sam Rivera.*\$30/ }).first(),
    ).toContainText("+$30");
  });
});
