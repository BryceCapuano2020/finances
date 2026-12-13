import type { Account, Goal } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const account = (
  over: Partial<Account> & Pick<Account, "id" | "name" | "balanceCents">,
): Account => ({
  source: "monarch",
  externalId: over.id,
  institution: "Sample Bank",
  type: "cash",
  subtype: "",
  updatedAt: "2030-12-09T00:00:00Z",
  ...over,
});

const accounts: Account[] = [
  account({ id: "chk", name: "CHECKING PLUS (...1234)", balanceCents: 1_234_500 }),
  account({
    id: "roth",
    name: "ALEX SAMPLE ROTH IRA (...5678)",
    institution: "Example Brokerage",
    type: "investment",
    balanceCents: 4_500_000,
  }),
  account({ id: "card", name: "CREDIT CARD", type: "credit", balanceCents: -250_000 }),
  account({
    id: "venmo",
    name: "Personal Profile",
    institution: "Venmo - Personal",
    balanceCents: 12_000,
  }),
];

const goals: Goal[] = [
  {
    id: "g1",
    name: "Rainy Day",
    targetCents: 2_000_000,
    currentCents: 0,
    monthlyPlannedCents: 100_000,
    accountIds: ["chk"],
    targetMonth: "2031-02",
  },
  {
    id: "g2",
    name: "Trip",
    targetCents: 400_000,
    currentCents: 110_000,
    monthlyPlannedCents: 30_000,
  },
  {
    id: "g3",
    name: "House",
    targetCents: 6_000_000,
    currentCents: 0,
    monthlyPlannedCents: 150_000,
  },
];

const open = (page: Page, overrides = {}) =>
  openLive(page, "/plan/goals", {
    "GET /api/snapshot": respond(200, { ...demoSnapshot(), accounts, goals }),
    ...overrides,
  });

const requests = (page: Page, method: string, part: string) => {
  const seen: { url: string; body: unknown }[] = [];
  page.on("request", (r) => {
    if (r.method() === method && r.url().includes(part))
      seen.push({ url: r.url(), body: r.postData() ? JSON.parse(r.postData() ?? "null") : null });
  });
  return seen;
};

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`goal editor at ${size.width}`, () => {
    test.use({ viewport: size });

    test("edit opens the goal in a drawer and keeps the cards in place", async ({ page }) => {
      await open(page);
      await page
        .getByRole("region", { name: "Trip" })
        .getByRole("button", { name: "Edit" })
        .click();
      const card = page.locator(".drawer");
      await expect(card.getByLabel("Name")).toHaveValue("Trip");
      await expect(page.getByRole("button", { name: "Save" })).toHaveCount(1);
      const names = await page
        .locator(".cards > *")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      expect(names).toEqual(["Rainy Day", "Trip", "House"]);
    });

    test("fields run in one column in order", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Add goal" }).click();
      const card = page.locator(".drawer");
      let last = -1;
      await expect(async () => {
        const x = (await card.boundingBox())?.x ?? -1;
        const settled = x === last;
        last = x;
        expect(settled).toBe(true);
      }).toPass();
      const labels = ["Name", "Target", "Target date", "Monthly"];
      const tops: number[] = [];
      for (const label of labels) {
        const box = await card.getByLabel(label, { exact: true }).boundingBox();
        tops.push(box?.y ?? -1);
      }
      expect([...tops].sort((a, b) => a - b)).toEqual(tops);
      expect(new Set(tops).size).toBe(4);
      const lefts = await Promise.all(
        labels.map(async (l) => (await card.getByLabel(l, { exact: true }).boundingBox())?.x),
      );
      expect(new Set(lefts).size).toBe(1);
      const accountsTop = (await card.getByText("Accounts", { exact: true }).boundingBox())?.y ?? 0;
      expect(accountsTop).toBeGreaterThan(tops[3] ?? 0);
    });

    test("accounts list asset accounts with clean names and balances", async ({ page }) => {
      await open(page);
      await page
        .getByRole("region", { name: "Trip" })
        .getByRole("button", { name: "Edit" })
        .click();
      const card = page.locator(".drawer");
      await expect(card.getByRole("checkbox")).toHaveCount(3);
      await expect(card.getByRole("checkbox", { name: "Checking Plus 1234" })).toBeVisible();
      await expect(card.getByRole("checkbox", { name: "Venmo" })).toBeVisible();
      await expect(card.getByRole("checkbox", { name: "Roth IRA 5678" })).toBeVisible();
      await expect(card.getByText("ALEX SAMPLE")).toHaveCount(0);
      await expect(card.getByText("CREDIT CARD")).toHaveCount(0);
      await expect(card.getByText("(...1234)")).toHaveCount(0);
      await expect(card.getByText("$12,345")).toBeVisible();
      const row = card.locator(".goal-account").filter({ hasText: "Checking Plus 1234" });
      const rowBox = await row.boundingBox();
      const balanceBox = await row.getByText("$12,345").boundingBox();
      expect((balanceBox?.x ?? 0) + (balanceBox?.width ?? 0)).toBeGreaterThan(
        (rowBox?.x ?? 0) + (rowBox?.width ?? 0) - 24,
      );
    });

    test("account checkboxes use the purple accent", async ({ page }) => {
      await open(page);
      await page
        .getByRole("region", { name: "Trip" })
        .getByRole("button", { name: "Edit" })
        .click();
      const box = page.locator(".drawer").getByRole("checkbox").first();
      const [accent, expected] = await box.evaluate((el) => [
        getComputedStyle(el).accentColor,
        getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
      ]);
      expect(accent).toBe("rgb(91, 47, 214)");
      expect(expected).toBe("#5b2fd6");
    });

    test("saved so far stays and follows the ticks", async ({ page }) => {
      await open(page);
      await page
        .getByRole("region", { name: "Rainy Day" })
        .getByRole("button", { name: "Edit" })
        .click();
      const card = page.locator(".drawer");
      const total = card.locator(".goal-saved");
      await expect(total).toContainText("Saved so far");
      await expect(total).toContainText("$12,345");
      await card.getByRole("checkbox", { name: "Venmo" }).check();
      await expect(total).toContainText("$12,465");
      await card.getByRole("checkbox", { name: "Checking Plus 1234" }).uncheck();
      await card.getByRole("checkbox", { name: "Venmo" }).uncheck();
      await expect(total).toContainText("Saved so far");
    });

    test("amounts format while typing", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Add goal" }).click();
      const card = page.locator(".drawer");
      const target = card.getByLabel("Target", { exact: true });
      await target.pressSequentially("100000");
      await expect(target).toHaveValue("$100,000");
      await card.getByLabel("Monthly").pressSequentially("1250.5");
      await expect(card.getByLabel("Monthly")).toHaveValue("$1,250.5");
      await page.keyboard.press("Escape");
      await page
        .getByRole("region", { name: "Trip" })
        .getByRole("button", { name: "Edit" })
        .click();
      await expect(page.locator(".drawer").getByLabel("Target", { exact: true })).toHaveValue(
        "$4,000",
      );
    });

    test("target date saves and flags a late projection", async ({ page }) => {
      const patches = requests(page, "PATCH", "/api/goals");
      await open(page, { "PATCH /api/goals/g2": respond(200, {}) });
      const rainy = page.getByRole("region", { name: "Rainy Day" });
      await expect(rainy).toContainText("Feb 2031");
      await expect(rainy.getByText("Late")).toBeVisible();
      const trip = page.getByRole("region", { name: "Trip" });
      await expect(trip.getByText("Late")).toHaveCount(0);
      await trip.getByRole("button", { name: "Edit" }).click();
      const drawer = page.locator(".drawer");
      await drawer.getByLabel("Target date").selectOption("2031-01");
      await drawer.getByRole("button", { name: "Save" }).click();
      await expect(trip).toContainText("Jan 2031");
      await expect(trip.getByText("Late")).toBeVisible();
      expect(patches[0]?.body).toMatchObject({ targetMonth: "2031-01" });
    });

    test("delete has no dialog and Undo brings the goal back", async ({ page }) => {
      let dialogs = 0;
      page.on("dialog", (d) => {
        dialogs += 1;
        void d.dismiss();
      });
      const deletes = requests(page, "DELETE", "/api/goals");
      const posts = requests(page, "POST", "/api/goals");
      await open(page, {
        "DELETE /api/goals/g2": respond(200, {}),
        "POST /api/goals": respond(200, { ...goals[1], id: "g9" }),
      });
      await page
        .getByRole("region", { name: "Trip" })
        .getByRole("button", { name: "Delete" })
        .click();
      await expect(page.getByRole("region", { name: "Trip" })).toHaveCount(0);
      expect(dialogs).toBe(0);
      expect(deletes).toHaveLength(1);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(page.getByRole("region", { name: "Trip" })).toBeVisible();
      expect(posts[0]?.body).toMatchObject({ name: "Trip", targetCents: 400_000 });
    });

    test("cards in a row share top and height at rest", async ({ page }) => {
      await open(page);
      let lastTops = "";
      await expect(async () => {
        const tops = JSON.stringify(
          await page
            .locator(".cards > *")
            .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top)),
        );
        const settled = tops === lastTops;
        lastTops = tops;
        expect(settled).toBe(true);
      }).toPass();
      const boxes = await page
        .locator(".cards > *")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
      const rows = new Map<number, number[]>();
      for (const b of boxes)
        rows.set(Math.round(b.top), [...(rows.get(Math.round(b.top)) ?? []), Math.round(b.height)]);
      for (const heights of rows.values()) expect(new Set(heights).size).toBe(1);
      if (size.width > 1000) expect([...rows.values()][0]).toHaveLength(3);
    });

    test("typing never scrolls the page", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Add goal" }).click();
      const card = page.locator(".drawer");
      await card.getByLabel("Name").focus();
      const before = await page.evaluate(() => window.scrollY);
      await card.getByLabel("Name").pressSequentially("Car fund");
      await card.getByLabel("Target", { exact: true }).pressSequentially("25000");
      await card.getByLabel("Monthly").pressSequentially("500");
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
    });
  });
}
