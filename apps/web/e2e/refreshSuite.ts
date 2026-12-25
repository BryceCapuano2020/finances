import { scheduleView } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { DEMO_TODAY, demoPlaidItems, demoSyncs } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";
import {
  arrival,
  type Bank,
  base,
  button,
  followed,
  holdNext,
  json,
  many,
  NOW,
  narrow,
  openBank,
  openRow,
  pill,
  press,
  ready,
  resting,
  row,
  rowOf,
  running,
  settled,
} from "./refreshBank.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

export const defineRefreshScrollTests = () => {
  for (const size of SIZES) {
    test.describe(`refresh scroll at ${size.width}`, () => {
      test.use({ viewport: size });

      test("new rows arrive without moving the list under the reader", async ({ page }) => {
        const bank = await openBank(page, { route: "/spending/transactions" });
        await expect(page.locator(".tx-block").first()).toBeVisible();
        await press(page);
        await expect(page.locator(".tx-block").first()).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 600));
        const anchor = page.locator(".tx-block").nth(14);
        const id = await anchor.getAttribute("data-tx-id");
        await settled(anchor);
        const before = (await rowOf(page, id ?? "").boundingBox())?.y ?? 0;
        await running(page);
        await bank.release();
        await expect(rowOf(page, arrival.id)).toBeAttached();
        await expect
          .poll(async () =>
            Math.abs(((await rowOf(page, id ?? "").boundingBox())?.y ?? 0) - before),
          )
          .toBeLessThan(2);
      });
    });
  }
};

const OWN_READS = [
  { screen: "change history", route: "/settings/activity", path: "/api/changes" },
  { screen: "account balances", route: "/wealth", path: "/api/account-history" },
  { screen: "investments", route: "/wealth", path: "/api/investments/performance" },
  { screen: "bills and paychecks", route: "/budget/schedule", path: "/api/schedule" },
  { screen: "duplicates", route: "/settings/connections", path: "/api/duplicates" },
];

const EMPTY: Record<string, unknown> = {
  "/api/changes": { batches: [], next: null },
  "/api/account-history": [],
  "/api/investments/performance": {},
  "/api/schedule": scheduleView([], [], { from: DEMO_TODAY, to: DEMO_TODAY }, DEMO_TODAY),
  "/api/duplicates": { pairs: [], groups: [] },
};

export const defineRefreshListTests = () => {
  test("a filter the new row does not match keeps the list and the selection", async ({ page }) => {
    const kept = row("plaid:kept", "Kept Grocer", { date: "2026-12-09" });
    const matching = row("plaid:matching", "Kept Grocer", { date: DEMO_TODAY });
    const bank = await openBank(page, {
      route: "/spending/transactions?q=Kept",
      rows: [kept],
      brings: (rows) => [arrival, matching, ...rows],
    });
    await openRow(page, kept.id);
    await button(page).click();
    await bank.release();
    await expect(rowOf(page, matching.id)).toBeAttached();
    await expect(rowOf(page, arrival.id)).toHaveCount(0);
    await expect(rowOf(page, kept.id)).toHaveClass(/sel/);
    await expect(page.getByRole("button", { name: "Close details" })).toBeVisible();
  });

  test("a pending row that posted shows once, while another row stays open", async ({ page }) => {
    const pending = row("plaid:pending", "Harbor Fuel", { pending: true, date: "2026-12-09" });
    const other = row("plaid:other", "Corner Grocer", { date: "2026-12-08" });
    const bank = await openBank(page, {
      route: "/spending/transactions",
      rows: [pending, other],
      brings: (rows) =>
        rows.map((t) => (t.id === pending.id ? { ...t, id: "plaid:posted", pending: false } : t)),
    });
    await openRow(page, other.id);
    await page.evaluate(() => window.scrollTo(0, 300));
    await settled(rowOf(page, other.id));
    const y = await page.evaluate(() => window.scrollY);
    await button(page).dispatchEvent("click");
    await bank.release();
    await expect(rowOf(page, "plaid:posted")).toBeAttached();
    await expect(rowOf(page, pending.id)).toHaveCount(0);
    await expect(rowOf(page, other.id)).toHaveClass(/sel/);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
  });

  for (const { screen, route, path } of OWN_READS) {
    test(`${screen} is read again after a sync`, async ({ page }) => {
      let reads = 0;
      const bank = await openBank(page);
      await page.route(
        (url) => url.pathname === path,
        (r) => {
          reads += 1;
          return json(r, EMPTY[path]);
        },
      );
      await page.goto(`/#${route}`);
      await expect.poll(() => reads).toBeGreaterThan(0);
      const before = reads;
      await button(page).click();
      await bank.release();
      await expect.poll(() => reads).toBeGreaterThan(before);
    });
  }
};

export const defineRefreshRaceTests = () => {
  test("a row marked while the list is read again stays marked", async ({ page }) => {
    const mine = row("plaid:mine", "Corner Grocer", { reviewed: false, date: "2026-12-08" });
    const bank = await openBank(page, { route: "/spending/transactions", rows: [mine] });
    await expect(rowOf(page, mine.id)).toBeVisible();
    await button(page).click();
    const list = await holdNext(page, (url) => url.pathname === "/api/transactions");
    const save = await holdNext(page, (url) =>
      decodeURIComponent(url.pathname).endsWith("plaid:mine"),
    );
    await bank.release();
    await list.waiting();
    const before = bank.rows;
    await rowOf(page, mine.id).locator(".check-btn").click();
    await save.waiting();
    await list.answer(before);
    bank.rows = bank.rows.map((t) => (t.id === mine.id ? { ...t, reviewed: true } : t));
    await save.answer(bank.rows.find((t) => t.id === mine.id));
    await expect(rowOf(page, arrival.id)).toBeAttached();
    await expect(rowOf(page, mine.id).locator(".check-btn")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("new rows do not push an open row off a long list", async ({ page }) => {
    const rows = many(600);
    const firstPage = [...rows, ...base.transactions]
      .toSorted((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
      .slice(0, 500);
    const last = firstPage.at(-1) as (typeof rows)[number];
    const bank = await openBank(page, {
      route: `/spending/transactions?tx=${last.id}`,
      rows,
      brings: (all) => [
        ...many(3).map((t, i) => ({ ...t, id: `plaid:zz-${i}`, date: DEMO_TODAY })),
        ...all,
      ],
    });
    await expect(page.getByRole("button", { name: "Close details" })).toBeVisible();
    await button(page).dispatchEvent("click");
    await bank.release();
    await expect(rowOf(page, "plaid:zz-0")).toBeAttached();
    await expect(page.getByRole("button", { name: "Close details" })).toBeVisible();
    expect(page.url()).toContain(last.id);
  });

  test("a bank that resumes during the read still reaches every screen", async ({ page }) => {
    let reads = 0;
    const bank = await openBank(page, { route: "/settings/connections" });
    await page.route("**/api/plaid/items/*/resume", (r) => json(r, { ok: true }));
    const paused = demoPlaidItems().map((i, n) => (n === 2 ? { ...i, status: "paused" } : i));
    await page.route("**/api/plaid/items", (r) => json(r, { items: paused }));
    await page.route("**/api/duplicates", (r) => {
      reads += 1;
      return json(r, { pairs: [], groups: [] });
    });
    await page.goto("about:blank");
    await page.goto("/#/settings/connections");
    await expect.poll(() => reads).toBeGreaterThan(0);
    const before = reads;
    await button(page).click();
    const slow = await holdNext(page, (url) => url.pathname === "/api/snapshot");
    await bank.release();
    await slow.waiting();
    await page.getByRole("button", { name: "Resume" }).first().click();
    await expect.poll(() => reads).toBeGreaterThan(before);
    await slow.answer({ ...base, transactions: bank.rows });
  });

  test("closing the panel with Back while typing still brings the rows in", async ({ page }) => {
    const mine = row("plaid:mine", "Corner Grocer", { date: "2026-12-08" });
    const bank = await openBank(page, { route: "/spending/transactions", rows: [mine] });
    await button(page).click();
    await openRow(page, mine.id);
    await page.getByRole("textbox", { name: "Notes" }).pressSequentially("half");
    await bank.release();
    await resting(page);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Close details" })).toHaveCount(0);
    await expect(rowOf(page, arrival.id)).toBeAttached();
  });
};

export const defineRefreshTests = () => {
  for (const size of SIZES) {
    test.describe(`refresh at ${size.width}`, () => {
      test.use({ viewport: size });

      test("one press syncs once, turns, then shows the new time and rests", async ({ page }) => {
        const bank = await openBank(page, {
          route: narrow(page) ? "/settings/connections" : "/spending",
        });
        if (!narrow(page)) await expect(pill(page)).toHaveText("4h");
        await button(page).focus();
        await button(page).press("Enter");
        await button(page).press("Enter");
        await running(page);
        await expect(button(page)).toBeFocused();
        await button(page).click({ force: true });
        await bank.release();
        if (!narrow(page)) await expect(pill(page)).toHaveText("now");
        await resting(page);
        await button(page).click({ force: true });
        expect(bank.syncs).toBe(1);
        await page.clock.fastForward(60_000);
        await ready(page);
      });

      test("half-typed words stay while the sync finishes, and are saved", async ({ page }) => {
        const mine = row("plaid:mine", "Corner Grocer", { date: "2026-12-08" });
        const bank = await openBank(page, {
          route: "/spending/transactions",
          rows: [mine],
          brings: (rows) => [
            arrival,
            ...rows.map((t) => (t.id === mine.id ? { ...t, date: "2026-12-09" } : t)),
          ],
        });
        await press(page);
        await openRow(page, mine.id);
        const notes = page.getByRole("textbox", { name: "Notes" });
        await notes.pressSequentially("half a tho");
        await bank.release();
        await resting(page);
        await expect(notes).toHaveValue("half a tho");
        await expect(notes).toBeFocused();
        await expect(rowOf(page, arrival.id)).toHaveCount(0);
        await notes.blur();
        await expect(rowOf(page, arrival.id)).toBeAttached();
        await expect(notes).toHaveValue("half a tho");
        await page.getByRole("button", { name: "Close details" }).click();
        await expect(page.getByRole("button", { name: "Close details" })).toHaveCount(0);
        expect(bank.patches.map((p) => p.body)).toEqual([{ notes: "half a tho" }]);
      });

      test("a pending row that posts while being edited says the words were not saved", async ({
        page,
      }) => {
        const pending = row("plaid:pending", "Harbor Fuel", { pending: true });
        const bank = await openBank(page, {
          route: "/spending/transactions",
          rows: [pending],
          brings: (rows) =>
            rows.map((t) =>
              t.id === pending.id ? { ...t, id: "plaid:posted", pending: false } : t,
            ),
        });
        await press(page);
        await openRow(page, pending.id);
        const notes = page.getByRole("textbox", { name: "Notes" });
        await notes.pressSequentially("receipt in car");
        await bank.release();
        await resting(page);
        await expect(notes).toHaveValue("receipt in car");
        await notes.blur();
        await expect(rowOf(page, "plaid:posted")).toBeAttached();
        await expect(page.getByRole("button", { name: "Close details" })).toHaveCount(0);
        await expect(page.getByRole("status")).toContainText(
          "Not saved. This pending charge has posted or been removed.",
        );
        expect(bank.patches[0]).toEqual({ id: pending.id, body: { notes: "receipt in car" } });
      });

      test("a pending row that posts under an open panel says so", async ({ page }) => {
        const pending = row("plaid:pending", "Harbor Fuel", { pending: true });
        const bank = await openBank(page, {
          route: "/spending/transactions",
          rows: [pending],
          brings: (rows) =>
            rows.map((t) =>
              t.id === pending.id ? { ...t, id: "plaid:posted", pending: false } : t,
            ),
        });
        await press(page);
        await openRow(page, pending.id);
        await bank.release();
        await expect(page.getByRole("status")).toContainText(
          "This pending charge has posted or been removed.",
        );
        await expect(page.getByRole("button", { name: "Close details" })).toHaveCount(0);
      });

      test("a row that is really gone while being edited keeps the old words", async ({ page }) => {
        const mine = row("plaid:mine", "Harbor Fuel");
        const bank = await openBank(page, {
          route: "/spending/transactions",
          rows: [mine],
          brings: (rows) => rows.filter((t) => t.id !== mine.id),
        });
        await press(page);
        await openRow(page, mine.id);
        const notes = page.getByRole("textbox", { name: "Notes" });
        await notes.pressSequentially("receipt in car");
        await bank.release();
        await resting(page);
        await notes.blur();
        await expect(page.getByRole("status")).toContainText("Transaction not found");
        await expect(page.getByRole("status")).not.toContainText("pending");
        expect(bank.patches[0]).toEqual({ id: mine.id, body: { notes: "receipt in car" } });
      });
    });
  }

  test("a sync that takes over a minute is waited for", async ({ page }) => {
    const bank = await openBank(page);
    await button(page).click();
    await running(page);
    await page.clock.fastForward(90_000);
    await running(page);
    await bank.release();
    await expect(pill(page)).toHaveText("1m");
    await resting(page);
  });

  test("leaving the screen leaves the sync running", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const bank = await openBank(page, { route: "/settings/connections" });
    await button(page).click();
    await running(page);
    await page.evaluate(() => {
      window.location.hash = "/spending";
    });
    await expect(page.locator("nav.segmented")).toBeVisible();
    await running(page);
    await bank.release();
    await resting(page);
    await page.evaluate(() => {
      window.location.hash = "/settings/connections";
    });
    await expect(button(page)).toHaveAttribute("aria-disabled", "true");
    expect(bank.syncs).toBe(1);
  });

  test("a press during the 6 hour sync waits for that sync", async ({ page }) => {
    let bank: Bank | null = null;
    bank = await openBank(page, {
      answer: (r) => {
        if (bank) bank.syncing = true;
        return json(r, { status: "running" });
      },
    });
    await button(page).click();
    await running(page);
    await page.clock.fastForward(5_000);
    await running(page);
    bank.rows = [arrival, ...bank.rows];
    bank.syncedAt = NOW;
    bank.syncing = false;
    await followed(page);
    await resting(page);
    expect(bank.syncs).toBe(1);
  });

  test("a sync running on load turns the icon without a press", async ({ page }) => {
    const bank = await openBank(page, { syncing: true });
    await running(page);
    await button(page).click({ force: true });
    bank.syncedAt = NOW;
    bank.syncing = false;
    await followed(page);
    await resting(page);
    expect(bank.syncs).toBe(0);
  });

  test("an offline press says so and can be tried again", async ({ page }) => {
    const bank = await openBank(page, { answer: (r) => r.abort("internetdisconnected") });
    await button(page).click();
    await expect(page.getByRole("status")).toContainText("Offline");
    await ready(page);
    await expect(pill(page)).toHaveText("4h");
    expect(bank.syncs).toBe(1);
  });

  test("a refused request shows its reason", async ({ page }) => {
    await openBank(page, { answer: respond(503, { error: "Plaid not configured" }) });
    await button(page).click();
    await expect(page.getByRole("status")).toContainText("Plaid not configured");
    await ready(page);
  });

  test("a sync where a bank failed shows as failed", async ({ page }) => {
    await openBank(page, {
      answer: async (r) => {
        const failed = { ...demoSyncs().plaid, ok: false };
        await page.route("**/api/sync-status", (status) =>
          json(status, { ...demoSyncs(), plaid: failed }),
        );
        await json(r, { status: "done", ok: false, error: "Example Bank: DOWN", runs: [] });
      },
    });
    await button(page).click();
    await expect(pill(page)).toHaveText("failed");
    await resting(page);
  });

  test("a row landing in Review leaves the open card alone", async ({ page }) => {
    const waiting = row("plaid:waiting", "Corner Grocer", { reviewed: false, date: "2026-12-08" });
    const bank = await openBank(page, {
      route: "/review",
      rows: [waiting],
      brings: (rows) => [{ ...arrival, reviewed: false, categoryId: null }, ...rows],
    });
    const card = page.locator(".rv-card").first();
    await expect(card).toBeVisible();
    const who = await card.locator(".rv-who").innerText();
    await button(page).click();
    await bank.release();
    await resting(page);
    await expect(card.locator(".rv-who")).toHaveText(who, { useInnerText: true });
  });

  test("a save in flight is not undone by the new rows", async ({ page }) => {
    const mine = row("plaid:mine", "Corner Grocer", { date: "2026-12-08" });
    const bank = await openBank(page, { route: "/spending/transactions", rows: [mine] });
    const save = await holdNext(page, (url) => decodeURIComponent(url.pathname).endsWith(mine.id));
    await button(page).click();
    await openRow(page, mine.id);
    const notes = page.getByRole("textbox", { name: "Notes" });
    await notes.fill("kept");
    await notes.blur();
    await bank.release();
    await resting(page);
    await expect(notes).toHaveValue("kept");
    await save.waiting();
    bank.rows = bank.rows.map((t) => (t.id === mine.id ? { ...t, notes: "kept" } : t));
    await save.answer(bank.rows.find((t) => t.id === mine.id));
    await expect(rowOf(page, arrival.id)).toBeAttached();
    await expect(notes).toHaveValue("kept");
  });

  test("no live bank shows no button, and demo keeps it off", async ({ page }) => {
    const paused = demoPlaidItems().map((i) => ({ ...i, status: "paused" as const }));
    await openLive(page, "/spending", {
      "GET /api/plaid/items": respond(200, { items: paused }),
    });
    await expect(pill(page)).toBeVisible();
    await expect(button(page)).toHaveCount(0);
    await page.unrouteAll();
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?demo#/settings/connections");
    await expect(page.locator(".page-head .refresh")).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator(".page-head .refresh")).toHaveAttribute("title", "Not in demo");
    await page.locator(".page-head .refresh").click({ force: true });
    expect(requests.filter((u) => u.includes("/api/"))).toEqual([]);
  });
};

const WIDE = [1440, 901];
const NARROW = [900, 768, 640, 390, 375];
const PHONES = [375, 390, 640];

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error("nothing drawn");
  return box;
};

const fitsWidth = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );

const shown = (page: Page) => page.getByRole("button", { name: "Refresh", exact: true });

export const defineRefreshLayoutTests = () => {
  for (const width of WIDE) {
    test(`the one button sits beside the sidebar pill at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openBank(page);
      for (const route of ["/spending", "/settings/connections"]) {
        await page.goto(`/#${route}`);
        await expect(page.locator("main h1")).toBeAttached();
        await expect(shown(page)).toHaveCount(1);
        const pillBox = await boxOf(page.locator(".sync-pill-group .sync-pill"));
        const buttonBox = await boxOf(shown(page));
        expect(buttonBox.x).toBeGreaterThanOrEqual(pillBox.x + pillBox.width);
        expect(
          Math.abs(pillBox.y + pillBox.height / 2 - buttonBox.y - buttonBox.height / 2),
        ).toBeLessThan(2);
        await fitsWidth(page);
      }
    });
  }

  for (const width of NARROW) {
    test(`the one button lines up in the Connections head at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openBank(page, { route: "/settings/connections" });
      await expect(shown(page)).toHaveCount(1);
      const head = page.locator(".page-head .aside");
      await expect(head.locator(".btn")).toHaveCount(3);
      const refresh = await boxOf(head.locator(".btn").nth(0));
      const investments = await boxOf(head.locator(".btn").nth(1));
      const bank = await boxOf(head.locator(".btn").nth(2));
      expect([investments.y, bank.y]).toEqual([refresh.y, refresh.y]);
      expect([investments.height, bank.height]).toEqual([refresh.height, refresh.height]);
      expect(investments.x - refresh.x - refresh.width).toBeCloseTo(
        bank.x - investments.x - investments.width,
        0,
      );
      const aside = await boxOf(head);
      expect(bank.x + bank.width).toBeCloseTo(aside.x + aside.width, 0);
      await fitsWidth(page);
      await page.goto("/#/spending");
      await expect(page.locator("nav.segmented")).toBeVisible();
      await expect(shown(page)).toHaveCount(0);
    });
  }

  for (const width of PHONES) {
    test(`the phone header is as it was at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openBank(page);
      // The loading frame draws its own header, which the loaded app replaces.
      await expect(page.locator(".dash-bar")).toBeVisible();
      await expect(page.locator(".roomhead .segmented")).toBeVisible();
      const header = page.locator(".roomhead");
      await expect(header.locator(".roomhead-end > *")).toHaveCount(2);
      await expect(header.locator(".sync-pill, .refresh")).toHaveCount(0);
      expect(
        await header.evaluate((el) => {
          const style = getComputedStyle(el);
          return [style.flexWrap, style.marginTop, style.marginBottom, el.clientHeight];
        }),
      ).toEqual(["nowrap", "0px", "-20px", 44]);
    });
  }

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`the icon turns unless motion is reduced (${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await openBank(page);
      await button(page).click();
      await running(page);
      const turns = await button(page)
        .locator("svg")
        .evaluate((svg) => getComputedStyle(svg).animationIterationCount);
      expect(turns).toBe(reducedMotion === "reduce" ? "1" : "infinite");
    });
  }
};
