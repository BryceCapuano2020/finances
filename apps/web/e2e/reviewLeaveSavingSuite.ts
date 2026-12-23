import { expect, type Page, type Route, test } from "@playwright/test";
import { METRICS_URL } from "../src/telemetry/constants.ts";
import { openLive, respond } from "./liveApi.ts";

const card = (page: Page) => page.locator(".rv-card:not(.leaving)").first();
const match = (page: Page) => card(page).locator("[data-payback-match]");
const done = (page: Page) => page.locator(".rv-progress .done");
const alert = (page: Page) => page.getByRole("alert");

const gate = () => {
  let open = () => {};
  const held = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { held, open };
};

// The app's writes. The telemetry beacon is left out: it goes once enough timings queue up.
const sentTo = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (r.method() !== "GET" && pathname.startsWith("/api/") && pathname !== METRICS_URL)
      sent.push(`${r.method()} ${pathname} ${r.postData() ?? ""}`);
  });
  return {
    all: sent,
    count: (start: string) => sent.filter((s) => s.startsWith(start)).length,
  };
};

const link = async (route: Route) => {
  const { chargeId, paybackId } = route.request().postDataJSON();
  await respond(200, { id: `link-${paybackId}`, chargeId, paybackId, confirmed: true })(route);
};

const leave = async (page: Page) => {
  await page.evaluate(() => {
    location.hash = "#/settings/rules";
  });
  await expect(page.locator(".rv")).toHaveCount(0);
};
const comeBack = async (page: Page) => {
  await page.evaluate(() => {
    location.hash = "#/review";
  });
  await expect(page.locator(".rv-progress")).toBeVisible();
};

const toPayback = async (page: Page) => {
  await expect(card(page)).toBeVisible();
  for (let i = 0; i < 60 && !(await match(page).count()); i++) await page.keyboard.press("j");
  await expect(match(page)).toBeVisible();
};

const toPlain = async (page: Page) => {
  await expect(card(page)).toBeVisible();
  const ready = async () =>
    (await card(page).locator(".rv-row").count()) === 1 && (await match(page).count()) === 0;
  for (let i = 0; i < 60 && !(await ready()); i++) await page.keyboard.press("j");
  expect(await ready()).toBe(true);
};

// Two payments from one person share a name, so a card is its name, date and amount.
const identity = async (page: Page) =>
  [
    await card(page).getByRole("heading").innerText(),
    await card(page).locator(".rv-who > .muted").innerText(),
    await card(page).locator(".rv-main > .num").innerText(),
  ].join("|");
const expectCard = (page: Page, name: string) => expect.poll(() => identity(page)).toBe(name);
const goBackTo = async (page: Page, name: string) => {
  for (let i = 0; i < 60 && (await identity(page)) !== name; i++) await page.keyboard.press("k");
  await expectCard(page, name);
};

// The first transaction write and every later one for the same row wait for `open`.
const heldRow = (status = 200) => {
  const { held, open } = gate();
  let first = "";
  const handler = async (route: Route) => {
    const { pathname } = new URL(route.request().url());
    first ||= pathname;
    if (pathname !== first) return respond(200)(route);
    await held;
    await respond(status, status === 200 ? {} : { error: "nope" })(route);
  };
  return { handler, open, path: () => first };
};

const patches = (page: Page, handler: (route: Route) => Promise<void>) =>
  page.route("**/api/transactions/*", (route) =>
    route.request().method() === "PATCH" ? handler(route) : route.fallback(),
  );

export const defineReviewLeaveSavingTests = () => {
  for (const key of ["x", "Enter", "p", "e", "1"] as const)
    test(`${key} after coming back to a payback still saving writes it once`, async ({ page }) => {
      const save = gate();
      await openLive(page, "/review", {
        "POST /api/payback-links": async (route) => {
          await save.held;
          await link(route);
        },
      });
      const sent = sentTo(page);
      await toPayback(page);
      const name = await identity(page);
      await page.keyboard.press("p");
      await expect.poll(() => sent.count("POST /api/payback-links")).toBe(1);
      const paybackId = JSON.parse(sent.all[0]?.split(" ").slice(2).join(" ") ?? "{}").paybackId;

      await leave(page);
      await comeBack(page);
      await expect(done(page)).toHaveCount(1);
      await expect.poll(() => identity(page)).not.toBe(name);
      if (key === "Enter")
        await card(page)
          .getByRole("button", { name: /Exclude/ })
          .focus();
      await page.keyboard.press(key);
      save.open();

      const row = `PATCH /api/transactions/${paybackId} `;
      await expect.poll(() => sent.count(row)).toBe(1);
      await page.clock.runFor(2000);
      expect(sent.count(row)).toBe(1);
      expect(
        sent.all.filter((s) => s.startsWith("POST") && s.includes(`"${paybackId}"`)),
      ).toHaveLength(1);
    });

  test("a key on a payback still saving, reached with Previous, writes nothing", async ({
    page,
  }) => {
    const save = gate();
    await openLive(page, "/review", {
      "POST /api/payback-links": async (route) => {
        await save.held;
        await link(route);
      },
    });
    const sent = sentTo(page);
    await toPayback(page);
    const name = await identity(page);
    await page.keyboard.press("p");
    await leave(page);
    await comeBack(page);
    await goBackTo(page, name);
    for (const key of ["x", "e", "p", "1"]) await page.keyboard.press(key);
    await expect(page.locator(".rv-pop")).toHaveCount(0);
    expect(sent.count("PATCH")).toBe(0);
    save.open();
    await expect.poll(() => sent.count("PATCH")).toBe(1);
    await page.clock.runFor(2000);
    expect(sent.count("PATCH")).toBe(1);
    expect(sent.count("POST")).toBe(1);
  });

  for (const away of [false, true])
    test(`a payback that fails ${away ? "while away" : "after coming back"} returns to work`, async ({
      page,
    }) => {
      const save = gate();
      let posts = 0;
      await openLive(page, "/review", {
        "POST /api/payback-links": async (route) => {
          if (posts++ > 0) return link(route);
          await save.held;
          await respond(500, { error: "nope" })(route);
        },
      });
      const sent = sentTo(page);
      await toPayback(page);
      const name = await identity(page);
      await page.keyboard.press("p");
      await leave(page);
      if (away) {
        const answered = page.waitForResponse("**/api/payback-links");
        save.open();
        await answered;
        await comeBack(page);
      } else {
        await comeBack(page);
        save.open();
      }
      await expect(alert(page)).toBeVisible();
      await expectCard(page, name);
      await expect(done(page)).toHaveCount(0);
      await page.keyboard.press("p");
      await expect.poll(() => sent.count("PATCH")).toBe(1);
      await expect(done(page)).toHaveCount(1);
      await expect(alert(page)).toHaveCount(0);
    });

  for (const key of ["e", "x", "1", "r"] as const)
    for (const away of [false, true])
      test(`a ${key} that fails ${away ? "while away" : "after coming back"} returns to work`, async ({
        page,
      }) => {
        const row = heldRow(500);
        await openLive(page, "/review", {
          "POST /api/rules": respond(200, { id: "rule-1" }),
          "DELETE /api/rules/rule-1": respond(200),
        });
        await patches(page, row.handler);
        const sent = sentTo(page);
        await toPlain(page);
        const name = await identity(page);
        await page.keyboard.press(key);
        await expect.poll(() => row.path()).not.toBe("");
        await leave(page);
        const failed = page.waitForResponse((r) => r.status() === 500);
        if (away) {
          row.open();
          await failed;
          await comeBack(page);
        } else {
          await comeBack(page);
          await expect.poll(() => identity(page)).not.toBe(name);
          row.open();
        }
        await expect(alert(page)).toBeVisible();
        await expectCard(page, name);
        const before = sent.count(`PATCH ${row.path()} `);
        await page.keyboard.press("x");
        await expect.poll(() => sent.count(`PATCH ${row.path()} `)).toBe(before + 1);
      });

  test("undo of a payback still saving, after coming back, takes that one back", async ({
    page,
  }) => {
    const save = gate();
    await openLive(page, "/review", {
      "POST /api/payback-links": async (route) => {
        await save.held;
        await link(route);
      },
      "DELETE /api/payback-links": respond(200),
    });
    await page.route("**/api/payback-links/*", respond(200));
    const sent = sentTo(page);
    await expect(card(page)).toBeVisible();
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(1);
    await expect.poll(() => sent.count("PATCH")).toBe(1);
    const earlier = sent.all[0]?.split(" ")[1];
    await toPayback(page);
    const name = await identity(page);
    await page.keyboard.press("p");
    await leave(page);
    await comeBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => sent.count("POST")).toBe(1);
    expect(sent.count("PATCH")).toBe(1);
    save.open();
    await expect.poll(() => sent.count("DELETE /api/payback-links/link-")).toBe(1);
    await expectCard(page, name);
    await expect(done(page)).toHaveCount(1);
    expect(sent.count(`PATCH ${earlier} `)).toBe(1);
    const writes = sent.all.filter(
      (s) => s.startsWith("PATCH") && !s.startsWith(`PATCH ${earlier} `),
    );
    expect(writes).toHaveLength(2);
    expect(writes[1]).toContain('"reviewed":false');
  });

  test("a key pressed behind an undo of a payback still saving writes nothing more", async ({
    page,
  }) => {
    const save = gate();
    await openLive(page, "/review", {
      "POST /api/payback-links": async (route) => {
        await save.held;
        await link(route);
      },
    });
    await page.route("**/api/payback-links/*", respond(200));
    const sent = sentTo(page);
    await toPayback(page);
    const name = await identity(page);
    await page.keyboard.press("p");
    await leave(page);
    await comeBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("x");
    save.open();
    await expect.poll(() => sent.count("DELETE /api/payback-links/link-")).toBe(1);
    await expectCard(page, name);
    await page.clock.runFor(2000);
    await expect(done(page)).toHaveCount(0);
    expect(sent.count("PATCH")).toBe(2);
  });

  test("undo after a later confirm takes the later one, not the payback still saving", async ({
    page,
  }) => {
    const save = gate();
    await openLive(page, "/review", {
      "POST /api/payback-links": async (route) => {
        await save.held;
        await link(route);
      },
    });
    const sent = sentTo(page);
    await toPayback(page);
    await page.keyboard.press("p");
    await leave(page);
    await comeBack(page);
    await toPlain(page);
    await page.keyboard.press("x");
    await expect.poll(() => sent.count("PATCH")).toBe(1);
    const later = sent.all.find((s) => s.startsWith("PATCH"))?.split(" ")[1];
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => sent.count(`PATCH ${later} `)).toBe(2);
    save.open();
    await expect.poll(() => sent.count("PATCH")).toBe(3);
    await page.clock.runFor(2000);
    await expect(done(page)).toHaveCount(1);
    expect(sent.count("DELETE")).toBe(0);
  });

  test("undo of a payback that then fails takes nothing else back", async ({ page }) => {
    const save = gate();
    await openLive(page, "/review", {
      "POST /api/payback-links": async (route) => {
        await save.held;
        await respond(500, { error: "nope" })(route);
      },
    });
    const sent = sentTo(page);
    await toPlain(page);
    await page.keyboard.press("x");
    await expect.poll(() => sent.count("PATCH")).toBe(1);
    await toPayback(page);
    const name = await identity(page);
    await page.keyboard.press("p");
    await leave(page);
    await comeBack(page);
    await page.keyboard.press("ControlOrMeta+z");
    save.open();
    await expect(alert(page)).toBeVisible();
    await expectCard(page, name);
    await page.clock.runFor(2000);
    await expect(done(page)).toHaveCount(1);
    expect(sent.count("PATCH")).toBe(1);
  });

  test("a key pressed while an undo is still saving waits for it", async ({ page }) => {
    const drop = gate();
    await openLive(page, "/review", { "POST /api/payback-links": link });
    await page.route("**/api/payback-links/*", async (route) => {
      await drop.held;
      await respond(200)(route);
    });
    const sent = sentTo(page);
    await toPayback(page);
    const name = await identity(page);
    await page.keyboard.press("p");
    await expect(done(page)).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => sent.count("DELETE")).toBe(1);
    await leave(page);
    await comeBack(page);
    await goBackTo(page, name);
    await page.keyboard.press("p");
    await expect(page.locator(".rv-progress")).toBeVisible();
    expect(sent.count("POST")).toBe(1);
    drop.open();
    await expect.poll(() => sent.count("POST")).toBe(2);
    await expect(done(page)).toHaveCount(1);
  });
};
