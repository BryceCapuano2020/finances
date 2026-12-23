import { DEMO_TODAY, type ScheduleEntry, scheduleView } from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot, withExamples } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const ROUTE = "/budget/schedule";
const DEMO = withExamples(demoSnapshot());
const SEED = DEMO.schedule ?? [];
const open = (page: Page, route: string) => openDemo(page, route, "examples");
const viewOf = (entries = SEED) =>
  scheduleView(
    entries,
    DEMO.transactions,
    { from: "2026-12-01", to: "2026-12-31" },
    DEMO_TODAY,
    DEMO.categories,
  );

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
  const base = SEED;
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
  const view = viewOf(entries);
  await openLive(page, ROUTE, {
    "GET /api/schedule": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(view) }),
  });
};

export const defineScheduleTests = (engine: string) => {
  test.describe(`bills and paychecks in ${engine}`, () => {
    test("opens from the Bills card and the palette, on its own URL", async ({ page }) => {
      await open(page, "/budget");
      await page.getByRole("link", { name: "Bills and paychecks" }).click();
      await expect(page).toHaveURL(/#\/budget\/schedule/);
      await expect(page.locator("main h1")).toHaveText("Bills and paychecks");
      await expect(page).toHaveTitle(/Bills and paychecks/);
      for (const name of ["Paychecks", "Bills", "Subscriptions"])
        await expect(page.getByRole("region", { name, exact: true })).toBeVisible();

      await open(page, "/spending");
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("combobox").fill("bills and pay");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#\/budget\/schedule/);
    });

    test("says what each row is and what is wrong with it", async ({ page }) => {
      await open(page, ROUTE);
      await expect(rowOf(page, "Northwind Payroll")).toContainText("+$3,200");
      await expect(rowOf(page, "Northwind Payroll")).toContainText("Every 2 weeks");
      await expect(rowOf(page, "City Power")).toContainText("about $87");
      await expect(rowOf(page, "Harbor Cable")).toContainText("No charge since Oct 5");
      await expect(rowOf(page, "Lakeside Cabin")).toContainText("One charge, Oct 20");
      await expect(rowOf(page, "Paper Route")).toContainText("Ended");
      await expect(rowOf(page, "Cloud Vault")).toContainText("New price $3 since Oct 14");
      await expect(rowOf(page, "Daily Gazette")).toContainText("Ended after Aug 15");
      await expect(rowOf(page, "Lumen Music")).toContainText("Now billed as Lumen Audio");
      await expect(page.locator(".sched")).not.toContainText(/your|·/i);
    });

    test("confirms one and takes it back", async ({ page }) => {
      await open(page, ROUTE);
      const row = rowOf(page, "Harbor Cable");
      await button(page, "Confirm Harbor Cable").click();
      await expect(page.locator(".toast")).toContainText("Confirmed Harbor Cable");
      await expect(row.getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
      await expect(button(page, "Ended, Harbor Cable")).toBeFocused();
      await undo(page).click();
      await expect(button(page, "Confirm Harbor Cable")).toBeVisible();
    });

    test("confirms every strong suggestion at once, with one Undo", async ({ page }) => {
      await open(page, ROUTE);
      await expect(confirmAll(page)).toHaveText("Confirm all 2");
      await confirmAll(page).click();
      await expect(page.locator(".toast")).toContainText("Confirmed 2");
      await expect(confirmAll(page)).toHaveCount(0);
      await expect(button(page, "Confirm Lakeside Cabin")).toBeVisible();
      await undo(page).click();
      await expect(confirmAll(page)).toHaveText("Confirm all 2");
    });

    test("offers Confirm all only for two or more", async ({ page }) => {
      await open(page, ROUTE);
      await expect(confirmAll(page)).toHaveText("Confirm all 2");
      await button(page, "Confirm Harbor Cable").click();
      await expect(button(page, "Confirm Pixel Arcade")).toBeVisible();
      await expect(confirmAll(page)).toHaveCount(0);
      await undo(page).click();
      await expect(confirmAll(page)).toHaveText("Confirm all 2");
    });

    test("edits an amount and a cadence", async ({ page }) => {
      await open(page, ROUTE);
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
      await open(page, ROUTE);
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

    test("counts an old first date from the next one", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Add").click();
      await panel(page).getByLabel("Name").fill("Parking Permit");
      await panel(page).getByLabel("Amount").fill("10000000.01");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("Amount is too large");
      await panel(page).getByLabel("Amount").fill("1234.56");
      await panel(page).getByLabel("Next date").click();
      await panel(page).getByLabel("Next date").fill("2019-01-05");
      await save(page).click();
      const row = rowOf(page, "Parking Permit");
      await expect(row.locator(".sched-date")).toHaveText("Jan 5");
      await expect(row).not.toContainText("Late");
    });

    test("ends a weekly one with an old first date today", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Add").click();
      await panel(page).getByLabel("Name").fill("Parking Permit");
      await panel(page).getByLabel("Amount").fill("12");
      await pick(page, "How often", "Weekly");
      await panel(page).getByLabel("Next date").click();
      await panel(page).getByLabel("Next date").fill("2019-01-05");
      await save(page).click();
      await button(page, "Edit Parking Permit").click();
      await panel(page).getByRole("button", { name: "End", exact: true }).click();
      await expect(page.locator(".toast")).toContainText("Ended Parking Permit");
      await expect(rowOf(page, "Parking Permit")).toContainText("Ended");
    });

    test("leaves the date blank when there is none", async ({ page }) => {
      await open(page, ROUTE);
      await expect(rowOf(page, "Harbor Cable").locator(".sched-date")).toHaveText("");
      await expect(rowOf(page, "Lakeside Cabin").locator(".sched-date")).toHaveText("");
      await expect(page.locator(".sched")).not.toContainText("?");
    });

    test("dismisses, ends and deletes, each with Undo", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Edit Harbor Cable").click();
      await panel(page).getByRole("button", { name: "Dismiss" }).click();
      await expect(rowOf(page, "Harbor Cable")).toHaveCount(0);
      await undo(page).click();
      await expect(rowOf(page, "Harbor Cable")).toHaveCount(1);

      await button(page, "Edit Cloud Vault").click();
      await panel(page).getByRole("button", { name: "End", exact: true }).click();
      await expect(rowOf(page, "Cloud Vault")).toContainText("Ended");
      await undo(page).click();
      await expect(rowOf(page, "Cloud Vault")).not.toContainText("Ended");

      await button(page, "Edit Cloud Vault").click();
      await panel(page).getByRole("button", { name: "Delete" }).click();
      await expect(rowOf(page, "Cloud Vault")).toHaveCount(0);
      await undo(page).click();
      await expect(rowOf(page, "Cloud Vault")).toHaveCount(1);
    });

    test("ends a quiet one from its row", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Ended, Harbor Cable").click();
      await expect(rowOf(page, "Harbor Cable")).not.toContainText("No charge");
      await expect(rowOf(page, "Harbor Cable")).toContainText("Ended");
    });

    test("accepts a new price, a new name and an end", async ({ page }) => {
      await open(page, ROUTE);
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
      await open(page, ROUTE);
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
      await open(page, ROUTE);
      await button(page, "Edit Fastlane Internet").click();
      await panel(page).getByLabel("Amount").fill("61");
      await save(page).click();
      await button(page, "Edit Fastlane Internet").click();
      await undo(page).click();
      await expect(panel(page).getByLabel("Amount")).toHaveValue("$55");
    });

    test("a date it cannot read keeps the form open", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Add").click();
      await panel(page).getByLabel("Name").fill("Car Tax");
      await panel(page).getByLabel("Amount").fill("300");
      await panel(page).getByLabel("Next date").fill("03/15/2031");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("Next date needs YYYY-MM-DD");
      await expect(rowOf(page, "Car Tax")).toHaveCount(0);
    });

    test("leaves the date of a stopped bill empty and saves it as it is", async ({ page }) => {
      const sent: unknown[] = [];
      await openLive(page, ROUTE, {
        "GET /api/schedule": serve(viewOf()),
        "PATCH /api/schedule/r-cable": (r) => {
          sent.push(r.request().postDataJSON());
          return respond(200, { changeId: "c1" })(r);
        },
      });
      const date = panel(page).getByLabel("Next date");
      await button(page, "Edit Harbor Cable").click();
      await expect(date).toHaveValue("");
      await panel(page).getByLabel("Name").fill("Harbor TV");
      await save(page).click();
      await expect(panel(page)).toHaveCount(0);
      expect(sent).toEqual([{ name: "Harbor TV" }]);

      await button(page, "Edit Harbor Cable").click();
      await pick(page, "How often", "Yearly");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("Next date is needed");
      expect(sent).toHaveLength(1);
      await date.fill("2027-02-05");
      await save(page).click();
      await expect(panel(page)).toHaveCount(0);
      expect(sent[1]).toMatchObject({ anchor: "2027-02-05", cadence: { every: "month" } });
    });

    test("saving a stopped bill unchanged confirms it without a date", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Edit Harbor Cable").click();
      await expect(panel(page).getByLabel("Next date")).toHaveValue("");
      await save(page).click();
      await expect(page.locator(".toast")).toContainText("Confirmed Harbor Cable");
    });

    test("ending one that has not started says when it ends", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Edit Maple Property Mgmt").click();
      await panel(page).getByRole("button", { name: "End", exact: true }).click();
      await expect(page.locator(".toast")).toContainText("Maple Property Mgmt ends Jan 1");
    });

    test("a slow save leaves a newer form alone, and says when it fails", async ({ page }) => {
      const view = viewOf();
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
      const view = viewOf();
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
      await open(page, ROUTE);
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

      await button(page, "Confirm Harbor Cable").focus();
      await page.keyboard.press("Enter");
      await expect(button(page, "Ended, Harbor Cable")).toBeFocused();
      await page.keyboard.press("ControlOrMeta+z");
      await expect(button(page, "Confirm Harbor Cable")).toBeVisible();
    });

    test("a click on a row opens the form, and its buttons do their own job", async ({ page }) => {
      await open(page, ROUTE);
      await button(page, "Confirm Harbor Cable").click();
      await expect(page.locator(".toast")).toContainText("Confirmed");
      await expect(panel(page)).toHaveCount(0);
      await rowOf(page, "Fastlane Internet")
        .locator(".sched-row")
        .click({ position: { x: 90, y: 8 } });
      await expect(panel(page).getByLabel("Name")).toHaveValue("Fastlane Internet");
    });

    test("a phone row opens on tap, with a pencil on the date line", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page, ROUTE);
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
      await expect(button(page, "Confirm Harbor Cable")).toHaveText("Confirm");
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
        await open(page, ROUTE);
        await button(page, "Edit Harbor Cable").click();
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
      const view = viewOf();
      const sent: Record<string, unknown>[] = [];
      const keep = (r: Route) => {
        sent.push(r.request().postDataJSON());
        return respond(200, { changeId: "c1" })(r);
      };
      await openLive(page, ROUTE, {
        "GET /api/schedule": serve(view),
        "PATCH /api/schedule/r-vault": keep,
        "PATCH /api/schedule/r-lumen": keep,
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
      const seeded = SEED.map((e) =>
        e.name === "Lakeside Cabin" ? { ...e, cadence: { every: "unknown" as const } } : e,
      );
      const view = viewOf(seeded);
      const sent: unknown[] = [];
      await openLive(page, ROUTE, {
        "GET /api/schedule": serve(view),
        "PATCH /api/schedule/r-cabin": (r) => {
          sent.push(r.request().postDataJSON());
          return respond(200, { changeId: "c1" })(r);
        },
      });
      await expect(confirmAll(page)).toHaveText("Confirm all 2");
      await button(page, "Confirm Lakeside Cabin").click();
      await expect(panel(page).getByRole("button", { name: /^How often/ })).toContainText("Choose");
      await save(page).click();
      await expect(panel(page).getByRole("alert")).toHaveText("How often is needed");
      expect(sent).toEqual([]);
      await pick(page, "How often", "Yearly");
      await panel(page).getByLabel("Next date").fill("2027-02-05");
      await save(page).click();
      await expect(panel(page)).toHaveCount(0);
      expect(sent).toEqual([expect.objectContaining({ cadence: expect.anything() })]);
    });

    test("a save that lost a race shows the fresh entry and keeps what was typed", async ({
      page,
    }) => {
      const before = viewOf();
      const after = viewOf(
        SEED.map((e) => (e.name === "Fastlane Internet" ? { ...e, amountCents: -7_000 } : e)),
      );
      let raced = false;
      const sent: Record<string, unknown>[] = [];
      await openLive(page, ROUTE, {
        "GET /api/schedule": (r) => serve(raced ? after : before)(r),
        "PATCH /api/schedule/r-internet": (r) => {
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
      ["confirm", "Confirm Harbor Cable"],
      ["end", "Ended, Harbor Cable"],
      ["accept", "Accept new name for Lumen Music"],
      ["dismiss", "Dismiss new name for Lumen Music"],
    ] as const) {
      test(`a ${what} that fails offline says so and leaves the row`, async ({ page }) => {
        const view = viewOf();
        await openLive(page, ROUTE, { "GET /api/schedule": serve(view) });
        await expect(button(page, press)).toBeVisible();
        await page.route("**/api/**", (r) => r.abort("internetdisconnected"));
        await button(page, press).click();
        await expect(page.locator(".toast")).toContainText(/offline|connection|reach|network/i);
        await expect(button(page, press)).toBeEnabled();
      });
    }

    test("a save offline keeps the form and what was typed", async ({ page }) => {
      const view = viewOf();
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
      await open(page, ROUTE);
      await button(page, "Edit Harbor Cable").click();
      const sizes = await page
        .locator(".sched h2, .drawer h2")
        .evaluateAll((all) => all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize)));
      expect(Math.max(...sizes)).toBeLessThanOrEqual(17);
    });

    test("every control on a phone is a 44 px target with a name", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await open(page, ROUTE);
      await expect(button(page, "Edit Harbor Cable")).toBeVisible();
      const small = (scope: string) =>
        page.locator(scope).evaluateAll((all) =>
          all
            .filter((el) => el.getClientRects().length > 0)
            .map((found) => {
              const el = found.matches("[type=checkbox]")
                ? (found.closest("label") ?? found)
                : found.matches(".sched-edit")
                  ? (found.closest(".sched-row") ?? found)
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
      await button(page, "Edit Harbor Cable").click();
      await expect(save(page)).toBeInViewport();
      await expect.poll(() => small(".drawer button, .drawer input")).toEqual([]);
    });

    for (const [mode, data] of [
      ["", demoSnapshot()],
      ["examples", DEMO],
    ] as const)
      test(`Budget, the calendar and this screen agree on every row ${mode}`, async ({ page }) => {
        const { categories, schedule = [] } = data;
        await openDemo(page, ROUTE, mode);
        await expect(page.locator(".sched-item")).toHaveCount(schedule.length);
        const rows = [];
        for (const entry of schedule) {
          const row = rowOf(page, entry.name);
          rows.push({
            entry,
            category: categories.find((c) => c.id === entry.categoryId)?.name,
            amount: (await row.locator(".sched-amount").innerText()).replace("about ", ""),
            date: await row.locator(".sched-date").innerText(),
            ended: (await row.locator(".sched-status").getByText("Ended").count()) > 0,
          });
        }
        const counted = rows.filter((r) => !r.ended && r.entry.strength !== "weak");
        const bills = counted.filter((r) => r.entry.kind !== "paycheck");
        const uncounted = rows.filter((r) => !counted.includes(r));

        await openDemo(page, "/spending", mode);
        const days = page.locator(".calendar .cal-day");
        await expect(days.first()).toBeVisible();
        const labels = await days.evaluateAll((all) =>
          all.map((el) => el.getAttribute("aria-label") ?? ""),
        );
        for (const { entry, category, amount } of bills) {
          const day = Number(entry.anchor.slice(8));
          const label = labels.find((l) => Number.parseInt(l, 10) === day) ?? "";
          const named = label.includes(entry.name) || label.includes(category ?? entry.name);
          expect(named, `${entry.name} on ${label}`).toBe(true);
          if (day > Number(DEMO_TODAY.slice(8))) expect(label).toContain(`${amount} due`);
        }
        for (const { entry } of uncounted)
          expect(labels.filter((label) => label.includes(entry.name))).toEqual([]);

        await openDemo(page, "/budget", mode);
        const card = page.locator("tr.plan-bill");
        await expect(card.first()).toBeVisible();
        const dollars = (text: string) => Number(text.replace(/[^0-9.]/g, ""));
        for (const category of new Set(bills.map((r) => r.category ?? r.entry.name))) {
          const own = bills.filter((r) => (r.category ?? r.entry.name) === category);
          const name = category === "Insurance" ? "Shield Insurance" : category;
          const line = card
            .filter({ has: page.locator("th", { hasText: name }) })
            .filter({ has: page.locator("td.muted", { hasText: /[0-9]/ }) });
          await expect(line).toHaveCount(1);
          const total = own.reduce((sum, r) => sum + dollars(r.amount), 0);
          await expect(line.locator('[data-label="Amount"]')).toContainText(
            `$${total.toLocaleString("en-US")}`,
          );
          const paid = (await line.getByText("Paid", { exact: true }).count()) > 0;
          expect(paid, name).toBe(own.every((r) => r.date.startsWith("Jan ")));
        }
        for (const { entry } of uncounted)
          await expect(card.filter({ hasText: entry.name })).toHaveCount(0);
        const pay = rows.find((r) => r.entry.kind === "paycheck");
        await expect(page.locator("main")).toContainText(`${pay?.amount.slice(1)} to savings`);
      });

    test("an empty list shows Add and nothing else", async ({ page }) => {
      await openMessy(page, []);
      await expect(button(page, "Add")).toBeVisible();
      await expect(page.locator(".sched section, .sched li")).toHaveCount(0);
      await expect(confirmAll(page)).toHaveCount(0);
    });

    test("Confirm all is one call, and Undo undoes that change", async ({ page }) => {
      const view = viewOf();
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
      const view = viewOf();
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
