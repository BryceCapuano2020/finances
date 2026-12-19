import { ACTIONS, type ActionName, type ActionPoint, actionLimitMs } from "@finances/core";
import { expect, type Locator, type Page, type Response, test } from "@playwright/test";
import { EVENT_DURATION_THRESHOLD_MS } from "../src/telemetry/constants.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });
test.describe.configure({ mode: "default" });

const RUNS = 5;
const NETWORK_MS = 150;
const TOLERANCE = 1.5;

type Mode = "demo" | "live";
type Drive = (page: Page, round: number) => Promise<void>;

type Setup = (page: Page) => Promise<void>;

interface Scenario {
  label?: string;
  route: string;
  setup?: Setup;
  drive: Drive;
}

const SKIPPED: Partial<Record<ActionName, string>> = {};

const KNOWN_OVER_LIVE: Record<string, number> = {
  "transactions.search": 190,
};

const alternating = (round: number) => (round + 1) % 2;

const title = (page: Page) => page.locator(".rv-card h2");

// Review ignores a click at the same spot within 120 ms of the last one (a double-tap guard). A
// run that clicks one button, undoes by key and clicks it again would land inside that window, so
// the click alternates between two spots that are further apart than the guard's 12 px.
const SPOTS = [
  { x: 8, y: 8 },
  { x: 40, y: 8 },
];

const reviewClick =
  (name: string): Drive =>
  async (page, round) => {
    const before = await title(page).innerText();
    await page
      .locator(".rv-card")
      .getByRole("button", { name })
      .first()
      .click({ position: SPOTS[alternating(round)] });
    await expect(title(page)).not.toHaveText(before);
  };

const footClick =
  (name: string): Drive =>
  async (page) => {
    const before = await title(page).innerText();
    await page.locator(".rv-foot").getByRole("button", { name }).click();
    await expect(title(page)).not.toHaveText(before);
  };

const undo = footClick("Undo");

// Writes to one transaction are queued, so an Undo clicked while the write it undoes is still in
// flight waits for it first. That wait is the earlier action's, not Undo's. Live runs wait for each
// write to land before the next click. Demo has no requests, so nothing is awaited.
const livePages = new WeakSet<Page>();

const landing = (page: Page): Promise<unknown> =>
  livePages.has(page)
    ? page.waitForResponse((r) => r.request().method() === "PATCH")
    : Promise.resolve();

const landed =
  (act: Drive): Drive =>
  async (page, round) => {
    const written = landing(page);
    await act(page, round);
    await written;
  };

const andBack =
  (act: Drive): Drive =>
  async (page, round) => {
    await landed(act)(page, round);
    await landed(undo)(page, round);
  };

const skipRefunds: Setup = async (page) => {
  await footClick("Next")(page);
  await footClick("Next")(page);
};

const nextThenBack: Drive = async (page) => {
  await footClick("Next")(page);
  await footClick("Previous")(page);
};

const pressedFlips = async (page: Page, button: Locator) => {
  const before = await button.getAttribute("aria-pressed");
  await button.click();
  await expect(button).not.toHaveAttribute("aria-pressed", before ?? "");
};

const reviewScenario = (drive: Drive): Scenario => ({
  route: "/review",
  setup: skipRefunds,
  drive,
});

const reviewKey =
  (key: string): Drive =>
  async (page) => {
    const before = await title(page).innerText();
    await page.keyboard.press(key);
    await expect(title(page)).not.toHaveText(before);
  };

const reviewKeys = (label: string, key: string): Scenario => ({
  ...reviewScenario(andBack(reviewKey(key))),
  label,
});

const keysThenBack = (label: string, forward: string, back: string): Scenario => ({
  ...reviewScenario(async (page) => {
    await reviewKey(forward)(page);
    await reviewKey(back)(page);
  }),
  label,
});

const isSearchRequest = (r: Response) => new URL(r.url()).pathname === "/api/transactions";

// The app records a request as settled on the frame after its body is read.
const framesPaint = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

const SCENARIOS: Partial<Record<ActionName, Scenario | Scenario[]>> = {
  "review.confirm": [reviewScenario(andBack(reviewClick("Confirm"))), reviewKeys("key", "e")],
  "review.exclude": [reviewScenario(andBack(reviewClick("Exclude"))), reviewKeys("key", "x")],
  "review.create-rule": [reviewScenario(andBack(reviewClick("Rule"))), reviewKeys("key", "r")],
  "review.pick-category": [
    reviewScenario(
      andBack(async (page) => {
        const before = await title(page).innerText();
        await page.locator(".rv-pick:not(.on)").first().click();
        await expect(title(page)).not.toHaveText(before);
      }),
    ),
    reviewKeys("key", "1"),
  ],
  "review.next": [reviewScenario(nextThenBack), keysThenBack("key", "ArrowRight", "ArrowLeft")],
  "review.previous": [reviewScenario(nextThenBack), keysThenBack("key", "ArrowRight", "ArrowLeft")],
  "review.undo": [
    reviewScenario(async (page, round) => {
      await landed(reviewClick("Confirm"))(page, round);
      await landed(undo)(page, round);
    }),
    // Confirm by key too. Review ignores a second click at the same spot within RETAP_MS as a
    // double tap, so a click on Confirm every round was dropped whenever a round ran fast.
    {
      ...reviewScenario(async (page, round) => {
        await landed(reviewKey("e"))(page, round);
        await landed(reviewKey("Meta+z"))(page, round);
      }),
      label: "key",
    },
  ],
  "nav.route": {
    route: "/spending",
    drive: async (page, round) => {
      const next = alternating(round) ? "/budget" : "/wealth";
      await page.evaluate((hash) => {
        window.location.hash = hash;
      }, next);
      await expect(page.locator("main h1")).toBeVisible();
      await framesPaint(page);
    },
  },
  "search.open": {
    route: "/spending",
    drive: async (page) => {
      await page.getByRole("button", { name: "Search" }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    },
  },
  "transactions.open": {
    route: "/spending/transactions",
    drive: async (page) => {
      await page.locator("[data-tx-open]").first().click();
      await expect(page.locator(".drawer")).toBeVisible();
      await expect(page.locator(".tx-block.sel")).toHaveCount(1);
      // Escape would record the close as a second transactions.open sample, so close by click.
      await page.getByRole("button", { name: "Close details" }).click();
      await expect(page.locator(".drawer")).toHaveCount(0);
    },
  },
  "transactions.search": {
    route: "/spending/transactions",
    drive: async (page, round) => {
      const input = page.getByRole("searchbox", { name: "Search" });
      if (round <= 0) await input.focus();
      // Every key sends a search request and a newer key aborts the one before it. Live runs wait
      // for the response to this key's text before the next key. Otherwise the aborted requests
      // settle early and the one that carries the cost can start after its window closed, and the
      // longest settled sample depends on how loaded the machine is. Demo has no requests.
      const text = `${await input.inputValue()}a`;
      const answered = livePages.has(page)
        ? page.waitForResponse(
            (r) => isSearchRequest(r) && new URL(r.url()).searchParams.get("text") === text,
          )
        : Promise.resolve(null);
      await page.keyboard.press("a");
      await expect(input).toHaveValue(text);
      await (await answered)?.finished();
      await framesPaint(page);
    },
  },
  "transactions.filter": {
    route: "/spending/transactions",
    drive: (page) => pressedFlips(page, page.locator(".chips .chip", { hasText: "Big charges" })),
  },
  "transactions.set-category": {
    route: "/spending/transactions",
    drive: async (page, round) => {
      if (round <= 0) {
        await page.locator(".tx-block").first().waitFor();
        await page.keyboard.press("j");
      }
      await page.keyboard.press("c");
      await expect(page.locator(".tx-picker")).toBeVisible();
      await page
        .locator(".picker-list button")
        .nth(round + 2)
        .click();
      await expect(page.locator(".tx-picker")).toHaveCount(0);
    },
  },
  "transactions.mark-reviewed": {
    route: "/spending/transactions",
    drive: (page) => pressedFlips(page, page.locator(".tx-block .check-btn").first()),
  },
  "transactions.edit-field": {
    route: "/spending/transactions",
    setup: async (page) => {
      await page.locator("[data-tx-open]").first().click();
      await page.locator(".drawer").waitFor();
    },
    drive: (page) =>
      pressedFlips(
        page,
        page.locator(".panel-toggles .check-btn", { hasText: "Hide from reports" }),
      ),
  },
  "budget.set-planned": [
    {
      route: "/budget",
      drive: async (page, round) => {
        const input = page.getByRole("textbox", { name: "Budget for Travel target" });
        await input.fill(String(1000 + round));
        await input.press("Enter");
        await expect(input).not.toBeFocused();
      },
    },
    {
      label: "plan cell",
      route: "/budget",
      drive: async (page, round) => {
        await page
          .getByRole("button", { name: /^(Edit|Set) plan for/ })
          .first()
          .click();
        const input = page.getByRole("textbox", { name: /^Plan for/ });
        await input.fill(String(500 + round));
        await input.press("Enter");
        await expect(input).toHaveCount(0);
      },
    },
  ],
  "budget.change-month": {
    route: "/budget",
    drive: async (page, round) => {
      const before = await page.locator("main h1").innerText();
      const name = alternating(round) ? "Next period" : "Previous period";
      await page.getByRole("button", { name }).first().click();
      await expect(page.locator("main h1")).not.toHaveText(before);
    },
  },
  "category.open": {
    route: "/spending",
    drive: async (page) => {
      await page.locator("[data-open-category]").first().click();
      await expect(page.locator(".drawer")).toBeVisible();
      // Escape would add a second category.open sample: focus returns to the link on keydown,
      // so the keyup lands on it. Half the samples would then be closes, and the median would
      // sit between the open and close clusters. A scrim click records only the open.
      await page.locator(".drawer-scrim").click({ position: { x: 5, y: 5 } });
      await expect(page.locator(".drawer")).toHaveCount(0);
    },
  },
  "wealth.change-range": {
    route: "/wealth",
    drive: async (page) => {
      const range = page.getByRole("group", { name: "Range" }).first();
      await range.locator("button[aria-pressed=false]").first().click();
    },
  },
  "rules.save": {
    route: "/settings/rules",
    drive: async (page) => {
      await page.locator("[data-rule]").first().click();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    },
  },
};

const variantsOf = (name: ActionName): Scenario[] => {
  const found = SCENARIOS[name];
  return found === undefined ? [] : [found].flat();
};

const testName = (name: ActionName, scenario: Scenario) =>
  scenario.label ? `${name} (${scenario.label})` : name;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const open = async (page: Page, mode: Mode, route: string) => {
  if (mode === "live") livePages.add(page);
  if (mode === "demo") await page.goto(`/?demo#${route}`);
  else {
    const sent: ActionPoint[] = [];
    beacons.set(page, sent);
    await openLive(
      page,
      route,
      { "POST /api/rules/apply": respond(200, { before: [], after: [] }) },
      "shifted",
    );
    await page.route("**/api/**", async (r) => {
      if (new URL(r.request().url()).pathname === "/api/metrics") {
        const body = r.request().postData();
        if (body) sent.push(...(JSON.parse(body) as ActionPoint[]));
        return r.fulfill({ status: 204 });
      }
      await new Promise((done) => setTimeout(done, NETWORK_MS));
      return r.fallback();
    });
  }
  await page.locator("main h1").waitFor();
};

// Each page keeps its own beacons, so one that arrives late from a closed page never reaches the
// next test.
const beacons = new WeakMap<Page, ActionPoint[]>();

const pointsOf = async (page: Page, mode: Mode): Promise<ActionPoint[]> => {
  if (mode === "demo") return page.evaluate(() => [...(window.__ingotMetrics ?? [])]);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  return [...(beacons.get(page) ?? [])];
};

const MARKER_ID = "settle-marker";
const MARKER_BUSY_MS = 40;

// Points are built after the interaction is reported and its requests settle, in order. A marker
// interaction that is slow enough to be reported (over the 16 ms threshold) is built after every
// earlier one, so seeing its point means the points before it are all in. It stops its own events
// at the window so nothing in the app reacts to the click.
const addMarker = ({ action, busyMs, id }: { action: string; busyMs: number; id: string }) => {
  const button = document.createElement("button");
  button.id = id;
  button.setAttribute("data-action", action);
  button.style.cssText = "position:fixed;top:0;left:0;width:24px;height:24px;z-index:2147483647";
  document.body.append(button);
  const own = (e: Event) => e.target === button;
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
    window.addEventListener(
      type,
      (e) => {
        if (!own(e)) return;
        e.stopImmediatePropagation();
        if (type !== "click") return e.preventDefault();
        const until = performance.now() + busyMs;
        while (performance.now() < until);
      },
      true,
    );
};

const allIn = async (page: Page, mode: Mode, name: ActionName) => {
  const action = ACTIONS.find((a) => a !== name);
  const seen = async () => (await pointsOf(page, mode)).filter((p) => p.action === action).length;
  const before = await seen();
  await page.evaluate(addMarker, { action: action ?? "", busyMs: MARKER_BUSY_MS, id: MARKER_ID });
  await page.locator(`#${MARKER_ID}`).click();
  await expect.poll(seen).toBeGreaterThan(before);
  await page.locator(`#${MARKER_ID}`).evaluate((el) => el.remove());
};

const readPoints = async (page: Page, mode: Mode, name: ActionName): Promise<ActionPoint[]> => {
  await allIn(page, mode, name);
  return pointsOf(page, mode);
};

type Metric = "durationMs" | "settledMs";

const measuredMetric = (mode: Mode): Metric => (mode === "live" ? "settledMs" : "durationMs");

const SLOW_EVENT_MS = 40;

// Event timing only reports an interaction that lasts 16 ms or more, so a fast keystroke leaves no
// point. Every click and key is held for 40 ms so each one is reported.
const slowEvents = (page: Page) =>
  page.evaluate((ms) => {
    for (const type of ["click", "keydown"])
      document.addEventListener(
        type,
        () => {
          const until = performance.now() + ms;
          while (performance.now() < until);
        },
        true,
      );
  }, SLOW_EVENT_MS);

// A known-over action only has to show its request settling over the network time, which needs
// a reported point. Its median is not compared with the ceiling, so slowing events does not
// change what is checked.
const measure = async (
  page: Page,
  mode: Mode,
  name: ActionName,
  scenario: Scenario,
  reported = false,
) => {
  await open(page, mode, scenario.route);
  await scenario.setup?.(page);
  if (reported) await slowEvents(page);
  await scenario.drive(page, -1);
  const warm = (await readPoints(page, mode, name)).length;
  for (let round = 0; round < RUNS; round++) await scenario.drive(page, round);
  const points = (await readPoints(page, mode, name)).slice(warm);
  const metric = measuredMetric(mode);
  const found = points.filter((p) => p.action === name).map((p) => p[metric]);
  const durations = points.filter((p) => p.action === name).map((p) => p.durationMs);
  const unrecorded = Array.from(
    { length: Math.max(0, RUNS - found.length) },
    () => EVENT_DURATION_THRESHOLD_MS,
  );
  return {
    median: median([...found, ...unrecorded]),
    durationMedian: median([...durations, ...unrecorded]),
    recorded: found,
  };
};

const drivenOrSkipped = (name: ActionName) => [name in SCENARIOS, name in SKIPPED];

test("every action is driven or skipped with a reason", () => {
  for (const name of ACTIONS) {
    const [driven, skipped] = drivenOrSkipped(name);
    expect(driven !== skipped, `${name} must be driven or skipped, not both or neither`).toBe(true);
  }
});

for (const mode of ["demo", "live"] as const) {
  test.describe(mode, () => {
    for (const name of ACTIONS) {
      for (const scenario of variantsOf(name)) {
        test(testName(name, scenario), async ({ page }) => {
          const knownOver = mode === "live" ? KNOWN_OVER_LIVE[testName(name, scenario)] : undefined;
          const {
            median: medianMs,
            durationMedian,
            recorded,
          } = await measure(page, mode, name, scenario, knownOver !== undefined);
          const limit = actionLimitMs(name);
          const ceiling = limit * TOLERANCE;
          console.log(
            `MEDIAN ${mode} ${testName(name, scenario)} duration ${durationMedian} settled ${medianMs} limit ${limit} recorded ${JSON.stringify(recorded)}`,
          );
          if (knownOver !== undefined) {
            expect(
              recorded.length,
              `${testName(name, scenario)} is listed as over its ${limit} ms limit at ${knownOver} ms`,
            ).toBeGreaterThan(0);
            expect(Math.max(...recorded)).toBeGreaterThanOrEqual(NETWORK_MS);
            return;
          }
          expect(
            medianMs,
            `${name} median ${medianMs} ms is over the ${ceiling} ms ceiling (limit ${limit} ms)`,
          ).toBeLessThanOrEqual(ceiling);
        });
      }
    }
  });
}

const COLD_REVIEW_LIMIT_MS = 200;

const routeTimes = (page: Page) =>
  page.evaluate(() =>
    (window.__ingotMetrics ?? []).filter((p) => p.action === "nav.route").map((p) => p.durationMs),
  );

test("nav.route (cold into Review)", async ({ browser }) => {
  const runs: number[] = [];
  for (let round = 0; round < RUNS; round++) {
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 1280, height: 800 },
      timezoneId: "UTC",
    });
    const page = await context.newPage();
    await open(page, "demo", "/spending");
    await allIn(page, "demo", "nav.route");
    await page.evaluate(() => {
      window.location.hash = "/review";
    });
    await expect.poll(async () => (await routeTimes(page)).length).toBeGreaterThan(0);
    runs.push((await routeTimes(page))[0]);
    await context.close();
  }
  console.log(
    `MEDIAN demo nav.route (cold into Review) ${median(runs)} runs ${JSON.stringify(runs)}`,
  );
  expect(median(runs)).toBeLessThanOrEqual(COLD_REVIEW_LIMIT_MS);
});

test.describe("attribution", () => {
  for (const name of ACTIONS) {
    for (const scenario of variantsOf(name)) {
      test(testName(name, scenario), async ({ page }) => {
        await open(page, "demo", scenario.route);
        await scenario.setup?.(page);
        await slowEvents(page);
        await scenario.drive(page, 0);
        const points = await readPoints(page, "demo", name);
        expect(points.map((p) => p.action)).toContain(name);
      });
    }
  }
});
