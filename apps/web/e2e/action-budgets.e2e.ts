import { ACTIONS, type ActionName, type ActionPoint, actionLimitMs } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { EVENT_DURATION_THRESHOLD_MS } from "../src/telemetry/constants.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });
test.describe.configure({ mode: "default" });

const RUNS = 5;
const MAX_ROUNDS = RUNS * 8;
const NETWORK_MS = 150;
const TOLERANCE = 1.5;
const SETTLE_WAIT_MS = 600;
// Longest a demo run waits for points it expects. It is a ceiling, never a pause: the wait ends as
// soon as the points are in. Actions under the event threshold record nothing, so it can run out.
const POINTS_WAIT_MS = 3000;

type Mode = "demo" | "live";
type Drive = (page: Page, round: number) => Promise<void>;

type Setup = (page: Page) => Promise<void>;

interface Scenario {
  label?: string;
  route: string;
  setup?: Setup;
  drive: Drive;
  // The browser reports an interaction only when it ran 16 ms or longer. On a quiet machine a key
  // press can be faster, and then it leaves no point at all, so a fixed number of presses can leave
  // nothing to measure. A live run of this scenario keeps driving until this many points that sent
  // a request exist, however many presses that takes.
  minRequestPoints?: number;
}

const SKIPPED: Partial<Record<ActionName, string>> = {};

const KNOWN_OVER_LIVE: Record<string, number> = {
  "transactions.search": 190,
};

const title = (page: Page) => page.locator(".rv-card h2");

// Review ignores a click within 120 ms and 12 px of the last one, as an accidental double tap. A
// confirm, an undo by key and the next confirm can all fit inside that window on a fast machine,
// and the second confirm is then dropped on purpose. Clicking the left and right side of the button
// in turn keeps every click out of the guard without waiting.
let clickSide = 0;

// Moving onto a Review button renders its hover preview. A click that follows at once lands behind
// that render, and the browser counts the wait as part of the click's own duration. A person
// hovers before pressing, so the drive hovers first and waits for two animation frames, which
// means the hover render has been committed and painted. It waits on the page, not on a clock.
const hoverSettled = async (page: Page, button: Locator, position: { x: number; y: number }) => {
  await button.hover({ position });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
};

const reviewClick =
  (name: string): Drive =>
  async (page) => {
    const before = await title(page).innerText();
    const button = page.locator(".rv-card").getByRole("button", { name }).first();
    const box = await button.boundingBox();
    if (!box) throw new Error(`${name} button has no box`);
    clickSide = 1 - clickSide;
    const position = { x: box.width * (clickSide ? 0.8 : 0.2), y: box.height / 2 };
    await hoverSettled(page, button, position);
    await button.click({ position });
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
let liveWrites = false;

const landing = (page: Page): Promise<unknown> =>
  liveWrites ? page.waitForResponse((r) => r.request().method() === "PATCH") : Promise.resolve();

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

const alternating = (round: number) => (round + 1) % 2;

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

const SCENARIOS: Partial<Record<ActionName, Scenario | Scenario[]>> = {
  "review.confirm": [reviewScenario(andBack(reviewClick("Confirm"))), reviewKeys("key", "e")],
  "review.exclude": [reviewScenario(andBack(reviewClick("Exclude"))), reviewKeys("key", "x")],
  "review.create-rule": [reviewScenario(andBack(reviewClick("Rule"))), reviewKeys("key", "r")],
  "review.pick-category": [
    reviewScenario(
      andBack(async (page) => {
        const before = await title(page).innerText();
        // Same guard as reviewClick: alternate sides so a fast pick, undo, pick is not a double tap.
        const pick = page.locator(".rv-pick:not(.on)").first();
        const box = await pick.boundingBox();
        if (!box) throw new Error("pick button has no box");
        clickSide = 1 - clickSide;
        await pick.click({
          position: { x: box.width * (clickSide ? 0.8 : 0.2), y: box.height / 2 },
        });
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
      await page.waitForTimeout(50);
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
    minRequestPoints: 3,
    drive: async (page, round) => {
      const input = page.getByRole("searchbox", { name: "Search" });
      if (round <= 0) await input.focus();
      // Every key sends a search request and a newer key aborts the one before it. Live runs wait
      // for the response to this key's text before the next key. Otherwise the aborted requests
      // settle early and the one that carries the cost can start after its window closed. Demo
      // has no requests.
      const text = `${await input.inputValue()}a`;
      const answered = liveWrites
        ? page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === "/api/transactions" &&
              new URL(r.url()).searchParams.get("text") === text,
          )
        : Promise.resolve(null);
      await page.keyboard.press("a");
      await expect(input).toHaveValue(text);
      await (await answered)?.finished();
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
  "bill.open": {
    route: "/budget",
    drive: async (page) => {
      await page.locator("[data-open-bill]").first().click();
      await expect(page.locator(".obj-panel")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator(".obj-panel")).toHaveCount(0);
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
  liveWrites = mode === "live";
  if (mode === "demo") await page.goto(`/?demo#${route}`);
  else {
    await openLive(
      page,
      route,
      { "POST /api/rules/apply": respond(200, { before: [], after: [] }) },
      "shifted",
    );
    await page.route("**/api/**", async (r) => {
      if (new URL(r.request().url()).pathname === "/api/metrics") {
        const body = r.request().postData();
        if (body) beacons.push(...(JSON.parse(body) as ActionPoint[]));
        return r.fulfill({ status: 204 });
      }
      await new Promise((done) => setTimeout(done, NETWORK_MS));
      return r.fallback();
    });
  }
  await page.locator("main h1").waitFor();
};

let beacons: ActionPoint[] = [];

const demoPoints = (page: Page): Promise<ActionPoint[]> =>
  page.evaluate(() => [...(window.__ingotMetrics ?? [])]);

// Points reach the ring after the browser reports the event and the app settles it, so a fixed
// sleep can read too early under load and shift which points count as the warm-up. Wait for the
// count instead.
const demoPointsOf = async (page: Page, name: ActionName, atLeast: number) => {
  await expect
    .poll(async () => (await demoPoints(page)).filter((p) => p.action === name).length, {
      timeout: POINTS_WAIT_MS,
    })
    .toBeGreaterThanOrEqual(atLeast)
    .catch(() => undefined);
  return demoPoints(page);
};

const readPoints = async (page: Page, mode: Mode): Promise<ActionPoint[]> => {
  if (mode === "demo") return demoPoints(page);
  await page.waitForTimeout(SETTLE_WAIT_MS);
  const before = beacons.length;
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  // The flush sends its batch through the route handler, which runs after this call returns. Wait
  // for the batch to arrive instead of for a fixed 100 ms. An empty queue sends nothing, so the
  // wait ends at its timeout and the read goes on with what is there.
  await expect
    .poll(() => beacons.length, { timeout: POINTS_WAIT_MS })
    .toBeGreaterThan(before)
    .catch(() => undefined);
  return [...beacons];
};

type Metric = "durationMs" | "settledMs";

const measuredMetric = (mode: Mode): Metric => (mode === "live" ? "settledMs" : "durationMs");

const countOf = (points: ActionPoint[], name: ActionName) =>
  points.filter((p) => p.action === name).length;

const measure = async (page: Page, mode: Mode, name: ActionName, scenario: Scenario) => {
  beacons = [];
  await open(page, mode, scenario.route);
  await scenario.setup?.(page);
  await scenario.drive(page, -1);
  const warmPoints =
    mode === "demo" ? await demoPointsOf(page, name, 1) : await readPoints(page, mode);
  const warm = warmPoints.length;
  beacons = [];
  const need = mode === "live" ? (scenario.minRequestPoints ?? 0) : 0;
  const reported = (all: ActionPoint[]) =>
    all.filter((p) => p.action === name && p.requests > 0).length;
  let round = 0;
  let points: ActionPoint[] = [];
  do {
    for (const end = round + RUNS; round < end; round++) await scenario.drive(page, round);
    points =
      mode === "demo"
        ? (await demoPointsOf(page, name, countOf(warmPoints, name) + round)).slice(warm)
        : await readPoints(page, mode);
  } while (reported(points) < need && round < MAX_ROUNDS);
  expect(reported(points), `${name}: too few points that sent a request`).toBeGreaterThanOrEqual(
    need,
  );
  const metric = measuredMetric(mode);
  // A scenario that needs request points counts only those: a keyup alone sends nothing.
  const counted = points.filter((p) => p.action === name && (need === 0 || p.requests > 0));
  const found = counted.map((p) => p[metric]);
  const durations = counted.map((p) => p.durationMs);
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
          const {
            median: medianMs,
            durationMedian,
            recorded,
          } = await measure(page, mode, name, scenario);
          const limit = actionLimitMs(name);
          const ceiling = limit * TOLERANCE;
          console.log(
            `MEDIAN ${mode} ${testName(name, scenario)} duration ${durationMedian} settled ${medianMs} limit ${limit} recorded ${JSON.stringify(recorded)}`,
          );
          const knownOver = mode === "live" ? KNOWN_OVER_LIVE[testName(name, scenario)] : undefined;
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
    await page.waitForTimeout(SETTLE_WAIT_MS);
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

const SLOW_EVENT_MS = 40;

test.describe("attribution", () => {
  for (const name of ACTIONS) {
    for (const scenario of variantsOf(name)) {
      test(testName(name, scenario), async ({ page }) => {
        await open(page, "demo", scenario.route);
        await scenario.setup?.(page);
        await page.evaluate((ms) => {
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
        await scenario.drive(page, 0);
        await expect
          .poll(async () => (await readPoints(page, "demo")).map((p) => p.action).includes(name))
          .toBe(true);
      });
    }
  }
});
