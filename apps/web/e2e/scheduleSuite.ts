import { readFileSync } from "node:fs";
import type { ScheduleEntry } from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { type ScheduleSeed, scheduleStore } from "../src/fixtureSchedule.ts";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const ROUTE = "/budget/schedule";
const SEED: ScheduleSeed = JSON.parse(
  readFileSync(new URL("../public/demo-schedule.json", import.meta.url), "utf8"),
);
const storeOf = (entries = SEED.entries) =>
  scheduleStore({ ...SEED, entries }, demoSnapshot().transactions);

const rowOf = (page: Page, name: string) => page.locator(".sched-item").filter({ hasText: name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const panel = (page: Page) => page.getByRole("dialog");
const undo = (page: Page) => page.locator(".toast").getByRole("button", { name: "Undo" });
const confirmAll = (page: Page) => page.getByRole("button", { name: /^Confirm all \d+$/ });
const save = (page: Page) => panel(page).getByRole("button", { name: "Save" });

const pick = async (page: Page, label: string, option: string) => {
  await panel(page)
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .click();
  await page.locator(".menu-popover").getByRole("button", { name: option, exact: true }).click();
};

const layout = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const clipped = [...document.querySelectorAll<HTMLElement>(".sched *")].filter(
      (el) =>
        !el.closest(".drawer, .sr") &&
        !el.classList.contains("logo") &&
        (el.getBoundingClientRect().right > width + 0.5 ||
          (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)),
    );
    return {
      fits: document.documentElement.scrollWidth <= width,
      clipped: clipped.map((el) => `${el.className} ${el.textContent}`),
    };
  });

const panelScrolls = (page: Page) =>
  page.locator(".drawer").evaluate((el) => el.scrollHeight - el.clientHeight);

const messy = (): ScheduleEntry[] => {
  const base = SEED.entries;
  return Array.from({ length: 60 }, (_, i) => {
    const from = base[i % base.length] as ScheduleEntry;
    const long = `${"Extraordinarily".repeat(3)} Longwinded Cooperative Utility Services ${i}`;
    return {
      ...from,
      id: `manual:${i}`,
      name: i % 3 ? long : from.name,
      payees: from.payees,
      amountCents: Math.sign(from.amountCents) * 999_999_999_999,
    };
  });
};

const openMessy = async (page: Page, entries: ScheduleEntry[]) => {
  const view = await storeOf(entries).load();
  await openLive(page, ROUTE, {
    "GET /api/schedule": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(view) }),
  });
};

export const defineScheduleTests = (engine: string) => {
  test.describe(`bills and paychecks in ${engine}`, () => {
    test("opens from the Bills card and the palette, on its own URL", async ({ page }) => {
      await openDemo(page, "/budget");
      await page.getByRole("link", { name: "Bills and paychecks" }).click();
      await expect(page).toHaveURL(/#\/budget\/schedule/);
      await expect(page.locator("main h1")).toHaveText("Bills and paychecks");
      await expect(page).toHaveTitle(/Bills and paychecks/);
      for (const name of ["Paychecks", "Bills", "Subscriptions"])
        await expect(page.getByRole("region", { name, exact: true })).toBeVisible();

      await openDemo(page, "/spending");
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox").fill("bills and pay");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#\/budget\/schedule/);
    });

    test("says what each row is and what is wrong with it", async ({ page }) => {
      await openDemo(page, ROUTE);
      await expect(rowOf(page, "Northwind Payroll")).toContainText("+$3,200");
      await expect(rowOf(page, "Northwind Payroll")).toContainText("Every 2 weeks");
      await expect(rowOf(page, "City Power")).toContainText("about $90");
      await expect(rowOf(page, "Harbor Cable")).toContainText("No charge since Oct 5");
      await expect(rowOf(page, "Lakeside Cabin")).toContainText("One charge, Oct 20");
      await expect(rowOf(page, "Paper Route")).toContainText("Ended");
      await expect(rowOf(page, "Cloud Vault")).toContainText("New price $3 since Nov 4");
      await expect(rowOf(page, "Daily Gazette")).toContainText("Ended after Aug 15");
      await expect(rowOf(page, "Lumen Music")).toContainText("Now billed as Lumen Audio");
      await expect(page.locator(".sched")).not.toContainText(/your|·/i);
    });

    test("confirms one and takes it back", async ({ page }) => {
      await openDemo(page, ROUTE);
      const row = rowOf(page, "Maple Property");
      await button(page, "Confirm Maple Property Mgmt").click();
      await expect(page.locator(".toast")).toContainText("Confirmed Maple Property Mgmt");
      await expect(row.getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
      await expect(button(page, "Edit Maple Property Mgmt")).toBeFocused();
      await undo(page).click();
      await expect(button(page, "Confirm Maple Property Mgmt")).toBeVisible();
    });

    test("confirms every strong suggestion at once, with one Undo", async ({ page }) => {
      await openDemo(page, ROUTE);
      await expect(confirmAll(page)).toHaveText("Confirm all 3");
      await confirmAll(page).click();
      await expect(page.locator(".toast")).toContainText("Confirmed 3");
      await expect(confirmAll(page)).toHaveCount(0);
      await expect(button(page, "Confirm Lakeside Cabin")).toBeVisible();
      await undo(page).click();
      await expect(confirmAll(page)).toHaveText("Confirm all 3");
    });

    test("edits an amount and a cadence", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Edit Fastlane Internet").click();
      await panel(page).getByLabel("Amount").fill("61.50");
      await pick(page, "How often", "Every 2 weeks");
      await save(page).click();
      await expect(panel(page)).toHaveCount(0);
      const row = rowOf(page, "Fastlane Internet");
      await expect(row).toContainText("$62");
      await expect(row).toContainText("Every 2 weeks");
      await undo(page).click();
      await expect(row).toContainText("$55");
      await expect(row).toContainText("Monthly");
    });

    test("adds one", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Add").click();
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("Name is needed");
      await panel(page).getByLabel("Name").fill("Parking Permit");
      await panel(page).getByLabel("Amount").fill("40");
      await panel(page).getByRole("button", { name: "Subscription" }).click();
      await save(page).click();
      await expect(
        page.getByRole("region", { name: "Subscriptions" }).locator(".sched-item"),
      ).toContainText([/Parking Permit/]);
      await undo(page).click();
      await expect(rowOf(page, "Parking Permit")).toHaveCount(0);
    });

    test("dismisses, ends and deletes, each with Undo", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Edit Northwind Payroll").click();
      await panel(page).getByRole("button", { name: "Dismiss" }).click();
      await expect(rowOf(page, "Northwind Payroll")).toHaveCount(0);
      await undo(page).click();
      await expect(rowOf(page, "Northwind Payroll")).toHaveCount(1);

      await button(page, "Edit StreamBox").click();
      await panel(page).getByRole("button", { name: "End", exact: true }).click();
      await expect(rowOf(page, "StreamBox")).toContainText("Ended");
      await undo(page).click();
      await expect(rowOf(page, "StreamBox")).not.toContainText("Ended");

      await button(page, "Edit StreamBox").click();
      await panel(page).getByRole("button", { name: "Delete" }).click();
      await expect(rowOf(page, "StreamBox")).toHaveCount(0);
      await undo(page).click();
      await expect(rowOf(page, "StreamBox")).toHaveCount(1);
    });

    test("ends a quiet one from its row", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Ended, Harbor Cable").click();
      await expect(rowOf(page, "Harbor Cable")).not.toContainText("No charge");
      await expect(rowOf(page, "Harbor Cable")).toContainText("Ended");
    });

    test("accepts a new price, a new name and an end", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Accept new price for Cloud Vault").click();
      await expect(rowOf(page, "Cloud Vault")).not.toContainText("New price");
      await expect(rowOf(page, "Cloud Vault")).toContainText("$3");
      await button(page, "Accept new name for Lumen Music").click();
      await expect(rowOf(page, "Lumen Music")).not.toContainText("Now billed");
      await button(page, "Accept end for Daily Gazette").click();
      await expect(rowOf(page, "Daily Gazette")).toContainText("Ended");
      await undo(page).click();
      await expect(rowOf(page, "Daily Gazette")).toContainText("Ended after Aug 15");
    });

    test("dismisses an offered edit, with Undo", async ({ page }) => {
      await openDemo(page, ROUTE);
      for (const [offer, name, text] of [
        ["new price", "Cloud Vault", "New price"],
        ["new name", "Lumen Music", "Now billed"],
        ["end", "Daily Gazette", "Ended after"],
      ] as const) {
        await button(page, `Dismiss ${offer} for ${name}`).click();
        await expect(rowOf(page, name)).not.toContainText(text);
        await undo(page).click();
        await expect(rowOf(page, name)).toContainText(text);
      }
    });

    test("an open form follows an Undo, so Save cannot redo it", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Edit Fastlane Internet").click();
      await panel(page).getByLabel("Amount").fill("61");
      await save(page).click();
      await button(page, "Edit Fastlane Internet").click();
      await undo(page).click();
      await expect(panel(page).getByLabel("Amount")).toHaveValue("$55");
    });

    test("a date it cannot read keeps the form open", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Add").click();
      await panel(page).getByLabel("Name").fill("Car Tax");
      await panel(page).getByLabel("Amount").fill("300");
      await panel(page).getByLabel("Next date").fill("03/15/2031");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("Next date needs YYYY-MM-DD");
      await expect(rowOf(page, "Car Tax")).toHaveCount(0);
    });

    test("ending one that has not started says when it ends", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Edit Maple Property Mgmt").click();
      await panel(page).getByRole("button", { name: "End", exact: true }).click();
      await expect(page.locator(".toast")).toContainText("Maple Property Mgmt ends Jan 1");
    });

    test("a slow save leaves a newer form alone, and says when it fails", async ({ page }) => {
      const view = await storeOf().load();
      let release = () => {};
      const held = new Promise<void>((done) => {
        release = done;
      });
      await openLive(page, ROUTE, {
        "GET /api/schedule": (r) =>
          r.fulfill({ contentType: "application/json", body: JSON.stringify(view) }),
        "POST /api/schedule": async (r) => {
          await held;
          await respond(500, { error: "Could not save" })(r);
        },
      });
      await button(page, "Add").click();
      await panel(page).getByLabel("Name").fill("Parking Permit");
      await panel(page).getByLabel("Amount").fill("40");
      await save(page).click();
      await page.keyboard.press("Escape");
      await button(page, "Edit StreamBox").click();
      release();
      await expect(page.locator(".toast")).toContainText("Could not save");
      await expect(panel(page).getByLabel("Name")).toHaveValue("StreamBox");
    });

    test("a list that cannot reload says so", async ({ page }) => {
      const view = await storeOf().load();
      let reads = 0;
      await openLive(page, ROUTE, {
        "GET /api/schedule": (r) => {
          reads += 1;
          return reads > 1
            ? respond(500)(r)
            : r.fulfill({ contentType: "application/json", body: JSON.stringify(view) });
        },
        "POST /api/schedule/decide": respond(200, { changeId: "c1" }),
      });
      await confirmAll(page).click();
      await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    });

    test("works by keyboard alone", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Edit Fastlane Internet").focus();
      await page.keyboard.press("Enter");
      await expect(panel(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
      await expect(button(page, "Edit Fastlane Internet")).toBeFocused();

      await page.keyboard.press("Enter");
      const name = panel(page).getByLabel("Name");
      await name.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Fiber");
      await page.keyboard.press("Enter");
      await expect(panel(page)).toHaveCount(0);
      await expect(button(page, "Edit Fiber")).toBeVisible();

      await button(page, "Confirm Maple Property Mgmt").focus();
      await page.keyboard.press("Enter");
      await expect(button(page, "Edit Maple Property Mgmt")).toBeFocused();
      await page.keyboard.press("ControlOrMeta+z");
      await expect(button(page, "Confirm Maple Property Mgmt")).toBeVisible();
    });

    test("a click on a row opens the form, and its buttons do their own job", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Confirm Maple Property Mgmt").click();
      await expect(page.locator(".toast")).toContainText("Confirmed");
      await expect(panel(page)).toHaveCount(0);
      await rowOf(page, "Fastlane Internet")
        .locator(".sched-row")
        .click({ position: { x: 90, y: 8 } });
      await expect(panel(page).getByLabel("Name")).toHaveValue("Fastlane Internet");
    });

    test("a phone row opens on tap, with a pencil on the date line", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openDemo(page, ROUTE);
      const row = rowOf(page, "Fastlane Internet");
      const edit = button(page, "Edit Fastlane Internet");
      await expect(edit).toHaveText("");
      await expect(row.getByRole("button")).toHaveCount(1);
      const [pencil, date] = await Promise.all([
        edit.boundingBox(),
        row.locator(".sched-date").boundingBox(),
      ]);
      const middle = (box: typeof pencil) => (box?.y ?? 0) + (box?.height ?? 0) / 2;
      expect(Math.abs(middle(pencil) - middle(date))).toBeLessThan(4);
      expect((await row.boundingBox())?.height).toBeLessThan(110);
      await row.locator(".sched-row").click({ position: { x: 60, y: 8 } });
      await expect(panel(page).getByLabel("Name")).toHaveValue("Fastlane Internet");
      await page.keyboard.press("Escape");
      await expect(button(page, "Confirm Maple Property Mgmt")).toHaveText("Confirm");
      await expect(button(page, "Ended, Harbor Cable")).toHaveText("Ended");
    });

    for (const width of [1440, 768, 390, 375, 320]) {
      test(`an amount stays on one line at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openMessy(page, messy());
        await expect(page.locator(".sched-item")).toHaveCount(60);
        const broken = () =>
          page.locator(".sched-amount").evaluateAll((all) =>
            all
              .filter((el) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
                return lines.size > 1 || el.scrollWidth > el.clientWidth + 1;
              })
              .map((el) => el.textContent),
          );
        await expect.poll(broken).toEqual([]);
      });
    }

    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
      [375, 667],
      [320, 640],
    ] as const) {
      test(`the form fits without scrolling at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await openDemo(page, ROUTE);
        await button(page, "Edit Northwind Payroll").click();
        await expect(save(page)).toBeInViewport();
        await pick(page, "How often", "Twice a month");
        await expect(panel(page).getByRole("button", { name: "Delete" })).toBeInViewport();
        expect(await panelScrolls(page)).toBeLessThanOrEqual(0);
      });
    }

    for (const width of [1440, 768, 390, 375, 320]) {
      test(`clips nothing at ${width} with long names and huge amounts`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openMessy(page, messy());
        await expect(page.locator(".sched-item")).toHaveCount(60);
        await expect.poll(() => layout(page)).toEqual({ fits: true, clipped: [] });
      });
    }

    const serve = (view: unknown) => (r: Route) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(view) });

    test("accepts an offered price from its date, and an offered name by adding it", async ({
      page,
    }) => {
      const view = await storeOf().load();
      const sent: Record<string, unknown>[] = [];
      const keep = (r: Route) => {
        sent.push(r.request().postDataJSON());
        return respond(200, { changeId: "c1" })(r);
      };
      await openLive(page, ROUTE, {
        "GET /api/schedule": serve(view),
        "PATCH /api/schedule/manual%3ACloud%20Vault": keep,
        "PATCH /api/schedule/manual%3ALumen%20Music": keep,
      });
      await button(page, "Accept new price for Cloud Vault").click();
      await expect.poll(() => sent.length).toBe(1);
      await button(page, "Accept new name for Lumen Music").click();
      await expect.poll(() => sent.length).toBe(2);
      const price = view.edits.find((e) => e.reason === "amount");
      expect(sent[0]).toEqual({
        amountCents: price?.reason === "amount" ? price.amountCents : 0,
        amountFrom: price?.reason === "amount" ? price.since : "",
        planMonth: expect.stringMatching(/^\d{4}-\d{2}$/),
      });
      expect(sent[1]).toEqual({ addPayees: ["Lumen Audio"] });
    });

    test("asks for the rhythm of one that has none", async ({ page }) => {
      const seeded = SEED.entries.map((e) =>
        e.name === "Lakeside Cabin" ? { ...e, cadence: { every: "unknown" as const } } : e,
      );
      const view = await storeOf(seeded).load();
      const sent: unknown[] = [];
      await openLive(page, ROUTE, {
        "GET /api/schedule": serve(view),
        "PATCH /api/schedule/manual%3ALakeside%20Cabin": (r) => {
          sent.push(r.request().postDataJSON());
          return respond(200, { changeId: "c1" })(r);
        },
      });
      await expect(confirmAll(page)).toHaveText("Confirm all 3");
      await button(page, "Confirm Lakeside Cabin").click();
      await expect(panel(page).getByRole("button", { name: /^How often/ })).toContainText("Choose");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("How often is needed");
      expect(sent).toEqual([]);
      await pick(page, "How often", "Yearly");
      await save(page).click();
      await expect(panel(page)).toHaveCount(0);
      expect(sent).toEqual([expect.objectContaining({ cadence: expect.anything() })]);
    });

    test("a save that lost a race shows the fresh entry and keeps what was typed", async ({
      page,
    }) => {
      const before = await storeOf().load();
      const after = await storeOf(
        SEED.entries.map((e) =>
          e.name === "Fastlane Internet" ? { ...e, amountCents: -7_000 } : e,
        ),
      ).load();
      let raced = false;
      const sent: Record<string, unknown>[] = [];
      await openLive(page, ROUTE, {
        "GET /api/schedule": (r) => serve(raced ? after : before)(r),
        "PATCH /api/schedule/manual%3AFastlane%20Internet": (r) => {
          sent.push(r.request().postDataJSON());
          if (raced) return respond(200, { changeId: "c1" })(r);
          raced = true;
          return respond(409, { error: "a row changed while this write ran" })(r);
        },
      });
      await button(page, "Edit Fastlane Internet").click();
      await panel(page).getByLabel("Name").fill("Fiber");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("a row changed while this write ran");
      await expect(panel(page).getByLabel("Name")).toHaveValue("Fiber");
      await expect(panel(page).getByLabel("Amount")).toHaveValue("$70");
      await save(page).click();
      await expect(panel(page)).toHaveCount(0);
      expect(sent[1]).toEqual({ name: "Fiber" });
    });

    for (const [what, press] of [
      ["confirm", "Confirm Maple Property Mgmt"],
      ["end", "Ended, Harbor Cable"],
      ["accept", "Accept new name for Lumen Music"],
      ["dismiss", "Dismiss new name for Lumen Music"],
    ] as const) {
      test(`a ${what} that fails offline says so and leaves the row`, async ({ page }) => {
        const view = await storeOf().load();
        await openLive(page, ROUTE, { "GET /api/schedule": serve(view) });
        await expect(button(page, press)).toBeVisible();
        await page.route("**/api/**", (r) => r.abort("internetdisconnected"));
        await button(page, press).click();
        await expect(page.locator(".toast")).toContainText(/offline|connection|reach|network/i);
        await expect(button(page, press)).toBeEnabled();
      });
    }

    test("a save offline keeps the form and what was typed", async ({ page }) => {
      const view = await storeOf().load();
      await openLive(page, ROUTE, { "GET /api/schedule": serve(view) });
      await button(page, "Edit Fastlane Internet").click();
      await panel(page).getByLabel("Name").fill("Fiber");
      await page.route("**/api/**", (r) => r.abort("internetdisconnected"));
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toBeVisible();
      await expect(panel(page).getByLabel("Name")).toHaveValue("Fiber");
      await expect(save(page)).toBeEnabled();
    });

    test("section and form titles stay at 17 px or less", async ({ page }) => {
      await openDemo(page, ROUTE);
      await button(page, "Edit Northwind Payroll").click();
      const sizes = await page
        .locator(".sched h2, .drawer h2")
        .evaluateAll((all) => all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize)));
      expect(Math.max(...sizes)).toBeLessThanOrEqual(17);
    });

    test("every control on a phone is a 44 px target with a name", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await openDemo(page, ROUTE);
      const small = (scope: string) =>
        page.locator(scope).evaluateAll((all) =>
          all
            .filter((el) => el.getClientRects().length > 0)
            .map((found) => {
              const el = found.matches("[type=checkbox]")
                ? (found.closest("label") ?? found)
                : found;
              const box = el.getBoundingClientRect();
              const after = getComputedStyle(el, "::after");
              const grown = (side: string) => -Number.parseFloat(side) || 0;
              const reach =
                after.content === "none"
                  ? [0, 0, 0, 0]
                  : [grown(after.top), grown(after.right), grown(after.bottom), grown(after.left)];
              const [t = 0, r = 0, b = 0, l = 0] = reach;
              const name = el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
              return { name, w: box.width + r + l, h: box.height + t + b };
            })
            .filter((c) => c.w < 43.5 || c.h < 43.5),
        );
      await expect.poll(() => small(".sched button")).toEqual([]);
      await button(page, "Edit Northwind Payroll").click();
      await expect(save(page)).toBeInViewport();
      await expect.poll(() => small(".drawer button, .drawer input")).toEqual([]);
    });

    test("an empty list shows Add and nothing else", async ({ page }) => {
      await openMessy(page, []);
      await expect(button(page, "Add")).toBeVisible();
      await expect(page.locator(".sched section, .sched li")).toHaveCount(0);
      await expect(confirmAll(page)).toHaveCount(0);
    });

    test("Confirm all is one call, and Undo undoes that change", async ({ page }) => {
      const view = await storeOf().load();
      const calls: string[] = [];
      await openLive(page, ROUTE, {
        "GET /api/schedule": (r) =>
          r.fulfill({ contentType: "application/json", body: JSON.stringify(view) }),
        "POST /api/schedule/decide": (r) => {
          calls.push(r.request().postData() ?? "");
          return respond(200, { changeId: "c1" })(r);
        },
        "POST /api/changes/c1/undo": (r) => {
          calls.push("undo c1");
          return respond(200, {})(r);
        },
      });
      await confirmAll(page).click();
      await undo(page).click();
      await expect.poll(() => calls.length).toBe(2);
      expect(JSON.parse(calls[0] as string).decisions).toHaveLength(view.rows.confirmIds.length);
      expect(calls[1]).toBe("undo c1");
    });

    test("a server error keeps the form and what was typed", async ({ page }) => {
      const view = await storeOf().load();
      await openLive(page, ROUTE, {
        "GET /api/schedule": (r) =>
          r.fulfill({ contentType: "application/json", body: JSON.stringify(view) }),
        "POST /api/schedule": respond(500, { error: "Could not save" }),
      });
      await button(page, "Add").click();
      await panel(page).getByLabel("Name").fill("Parking Permit");
      await panel(page).getByLabel("Amount").fill("40");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("Could not save");
      await expect(panel(page).getByLabel("Name")).toHaveValue("Parking Permit");
      await expect(panel(page).getByLabel("Amount")).toHaveValue("$40");
    });
  });
};
