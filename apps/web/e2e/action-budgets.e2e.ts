import { ACTIONS, type ActionName, type ActionPoint, actionLimitMs } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { EVENT_DURATION_THRESHOLD_MS } from "../src/telemetry/constants.ts";
import { openLive, respond } from "./liveApi.ts";
import { countedRowId, searchRoutes, timeRowGone } from "./searchTiming.ts";

test.use({ timezoneId: "UTC" });
test.describe.configure({ mode: "default" });

const RUNS = 5;
const MAX_ROUNDS = RUNS * 8;
const NETWORK_MS = 150;
const TOLERANCE = 1.5;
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
  // A second measure of the same drive, which the demo and attribution runs have no use for.
  liveOnly?: true;
  routes?: (state: PageState) => Parameters<typeof openLive>[2];
  // What a live run measures in place of the settled time, and what it may take over the ceiling.
  live?: { metric?: Metric; extraMs?: number };
  check?: (state: PageState, medianMs: number, ceilingMs: number) => void;
}

const SKIPPED: Partial<Record<ActionName, string>> = {};

const KNOWN_OVER_LIVE: Record<string, number> = {};

const title = (page: Page) => page.locator(".rv-card h2");

// Review ignores a click within 120 ms and 12 px of the last one, as an accidental double tap. A
// confirm, an undo by key and the next confirm can all fit inside that window on a fast machine,
// and the second confirm is then dropped on purpose. The side of the button follows the round, so
// two clicks in a row never land at the same spot. Nothing is awaited and no state is kept.
const clickApart = async (page: Page, button: Locator, round: number, hover = false) => {
  const box = await button.boundingBox();
  if (!box) throw new Error("button has no box");
  const position = { x: box.width * (round % 2 === 0 ? 0.2 : 0.8), y: box.height / 2 };
  if (hover) await hoverSettled(page, button, position);
  await button.click({ position });
};

// Moving onto a Review button renders its hover preview. A click that follows at once lands behind
// that render, and the browser counts the wait as part of the click's own duration. A person
// hovers before pressing, so the drive hovers first and waits for two animation frames, which
// means the hover render has been committed and painted. It waits on the page, not on a clock.
const hoverSettled = async (page: Page, button: Locator, position?: { x: number; y: number }) => {
  await button.hover(position ? { position } : {});
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
};

const reviewClick =
  (name: string): Drive =>
  async (page, round) => {
    const before = await title(page).innerText();
    const button = page.locator(".rv-card").getByRole("button", { name }).first();
    await clickApart(page, button, round, true);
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
interface PageState {
  live: boolean;
  // Points the page sent to the metrics route, kept per page so a late batch from a closed page
  // cannot reach the next test.
  beacons: ActionPoint[];
  received: number;
  // For a search: the texts whose total was asked, and how long each key took to drop its row.
  asked: string[];
  rowMs: number[];
}

const states = new WeakMap<Page, PageState>();
const stateOf = (page: Page): PageState => {
  const found = states.get(page) ?? {
    live: false,
    beacons: [],
    received: 0,
    asked: [],
    rowMs: [],
  };
  states.set(page, found);
  return found;
};

const landing = (page: Page): Promise<unknown> =>
  stateOf(page).live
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

const searchScenario = (): Scenario => ({
  route: "/spending/transactions",
  minRequestPoints: 3,
  routes: ({ asked }) => searchRoutes(asked),
  drive: async (page, round) => {
    const state = stateOf(page);
    const input = page.getByRole("searchbox", { name: "Search" });
    if (round <= 0) await input.focus();
    // Every key sends a search request and a newer key aborts the one before it. Live runs wait
    // for the responses to this key's text before the next key. Otherwise the aborted requests
    // settle early and the one that carries the cost can start after its window closed. Demo
    // has no requests.
    const text = `${await input.inputValue()}a`;
    const answered = (path: string) =>
      page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === path && new URL(r.url()).searchParams.get("text") === text,
      );
    const responses = state.live
      ? [answered("/api/transactions"), answered("/api/transactions/total")]
      : [];
    // The first key drops no row.
    const rowGone =
      state.live && text.length > 1 ? await timeRowGone(page, countedRowId(text.length)) : null;
    await page.keyboard.press("a");
    await expect(input).toHaveValue(text);
    if (rowGone) state.rowMs.push(await rowGone());
    for (const response of await Promise.all(responses)) await response.finished();
  },
});

const SCENARIOS: Partial<Record<ActionName, Scenario | Scenario[]>> = {
  "review.confirm": [reviewScenario(andBack(reviewClick("Confirm"))), reviewKeys("key", "e")],
  "review.exclude": [reviewScenario(andBack(reviewClick("Exclude"))), reviewKeys("key", "x")],
  "review.create-rule": [reviewScenario(andBack(reviewClick("Rule"))), reviewKeys("key", "r")],
  "review.pick-category": [
    reviewScenario(
      andBack(async (page, round) => {
        const before = await title(page).innerText();
        await clickApart(page, page.locator(".rv-pick:not(.on)").first(), round, false);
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
      // The next route change starts only after the app has settled this one, as a person's would.
      await idle(page);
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
  "transactions.search": [
    // The rows after a key. They must not wait for anything, the total included.
    {
      ...searchScenario(),
      live: { metric: "durationMs" },
      check: ({ rowMs }, _, ceilingMs) => {
        console.log(`MEDIAN live transactions.search rows gone ${median(rowMs)}`);
        expect(median(rowMs), "the rows of a key took too long").toBeLessThanOrEqual(ceilingMs);
      },
    },
    // The total of a list that is not whole, which takes one round trip the screen waits on.
    {
      ...searchScenario(),
      label: "total",
      liveOnly: true,
      live: { extraMs: NETWORK_MS },
      check: ({ asked }, medianMs) => {
        expect(medianMs, "the total left the measure").toBeGreaterThanOrEqual(NETWORK_MS);
        expect(asked, "each key asks for its total once").toEqual(
          asked.map((_, i) => "a".repeat(i + 1)),
        );
      },
    },
  ],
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
        page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" }),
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
      const link = page.locator("[data-open-category]").first();
      // The hover render is committed before the click, as it is for a person who points first.
      await hoverSettled(page, link);
      await link.click();
      await expect(page.locator(".drawer")).toBeVisible();
      // The open has made its point before the close starts. A close that lands while the open
      // is still presenting its frame stretches the open's duration on a busy machine.
      await idle(page);
      // Escape would add a second category.open sample: focus returns to the link on keydown,
      // so the keyup lands on it. Half the samples would then be closes, and the median would
      // sit between the open and close clusters. A scrim click records only the open.
      await page.locator(".drawer-scrim").click({ position: { x: 5, y: 5 } });
      await expect(page.locator(".drawer")).toHaveCount(0);
      // The next round starts after the app has settled the close, so it does not queue behind it.
      await idle(page);
    },
  },
  "account.open": {
    route: "/wealth",
    drive: async (page) => {
      const link = page.locator("a[data-account-id]").first();
      await hoverSettled(page, link);
      await link.click();
      await expect(page.locator(".drawer")).toBeVisible();
      await idle(page);
      await page.locator(".drawer-scrim").click({ position: { x: 5, y: 5 } });
      await expect(page.locator(".drawer")).toHaveCount(0);
      await idle(page);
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

const open = async (page: Page, mode: Mode, { route, routes }: Scenario) => {
  const state = stateOf(page);
  state.live = mode === "live";
  if (mode === "demo") await page.goto(`/?demo#${route}`);
  else {
    await openLive(
      page,
      route,
      { "POST /api/rules/apply": respond(200, { before: [], after: [] }), ...routes?.(state) },
      "shifted",
    );
    await page.route("**/api/**", async (r) => {
      if (new URL(r.request().url()).pathname === "/api/metrics") {
        const body = r.request().postData();
        if (body) {
          const sent = JSON.parse(body) as ActionPoint[];
          state.beacons.push(...sent);
          state.received += sent.length;
        }
        return r.fulfill({ status: 204 });
      }
      await new Promise((done) => setTimeout(done, NETWORK_MS));
      return r.fallback();
    });
  }
  await page.locator("main h1").waitFor();
};

// Resolves once the app has made a point for every interaction it has seen. Returns how many
// points it has made in all.
const idle = (page: Page): Promise<number> => page.evaluate(() => window.__ingotIdle?.() ?? 0);

const demoPoints = (page: Page): Promise<ActionPoint[]> =>
  page.evaluate(() => [...(window.__ingotMetrics ?? [])]);

// Points reach the ring after the browser reports the event and the app settles it. The app says
// when it has made every point it owes. An entry the browser queues late can still arrive after
// that, so the read polls the idle check until the count is there. Actions under the event
// threshold record nothing, so the poll can run out.
const demoPointsOf = async (page: Page, name: ActionName, atLeast: number) => {
  await expect
    .poll(
      async () => {
        await idle(page);
        return (await demoPoints(page)).filter((p) => p.action === name).length;
      },
      { timeout: POINTS_WAIT_MS },
    )
    .toBeGreaterThanOrEqual(atLeast)
    .catch(() => undefined);
  return demoPoints(page);
};

const readPoints = async (page: Page, mode: Mode): Promise<ActionPoint[]> => {
  if (mode === "demo") return demoPoints(page);
  const state = stateOf(page);
  const made = await idle(page);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  // The flush sends its batch through the route handler, which runs after this call returns. Wait
  // until every point the app made has arrived. A point lost on the way ends the wait at its
  // timeout and the read goes on with what is there.
  await expect
    .poll(() => state.received, { timeout: POINTS_WAIT_MS })
    .toBeGreaterThanOrEqual(made)
    .catch(() => undefined);
  return [...state.beacons];
};

type Metric = "durationMs" | "settledMs";

const measuredMetric = (mode: Mode): Metric => (mode === "live" ? "settledMs" : "durationMs");

const countOf = (points: ActionPoint[], name: ActionName) =>
  points.filter((p) => p.action === name).length;

const measure = async (page: Page, mode: Mode, name: ActionName, scenario: Scenario) => {
  await open(page, mode, scenario);
  await scenario.setup?.(page);
  await scenario.drive(page, -1);
  const warmPoints =
    mode === "demo" ? await demoPointsOf(page, name, 1) : await readPoints(page, mode);
  const warm = warmPoints.length;
  stateOf(page).beacons = [];
  stateOf(page).rowMs = [];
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
  const metric = (mode === "live" && scenario.live?.metric) || measuredMetric(mode);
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
        if (mode === "demo" && scenario.liveOnly) continue;
        test(testName(name, scenario), { tag: "@timing" }, async ({ page }) => {
          const {
            median: medianMs,
            durationMedian,
            recorded,
          } = await measure(page, mode, name, scenario);
          const limit = actionLimitMs(name);
          const ceiling = limit * TOLERANCE + (mode === "live" ? (scenario.live?.extraMs ?? 0) : 0);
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
          if (mode === "live") scenario.check?.(stateOf(page), medianMs, ceiling);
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

test("nav.route (cold into Review)", { tag: "@timing" }, async ({ browser }) => {
  const runs: number[] = [];
  for (let round = 0; round < RUNS; round++) {
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 1280, height: 800 },
      timezoneId: "UTC",
    });
    const page = await context.newPage();
    await open(page, "demo", { route: "/spending", drive: async () => {} });
    // Start-up work, such as lazy chunks, runs after load. The browser reports its main thread
    // idle once that work is done, so the cold run starts from rest without a clock.
    await idle(page);
    await page.evaluate(() => new Promise<void>((done) => requestIdleCallback(() => done())));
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
      if (scenario.liveOnly) continue;
      test(testName(name, scenario), async ({ page }) => {
        await open(page, "demo", scenario);
        await scenario.setup?.(page);
        await page.evaluate((ms) => {
          // On window: Review handles its keys in a capture listener there and stops them, so a
          // listener on document never sees them.
          for (const type of ["click", "keydown"])
            window.addEventListener(
              type,
              () => {
                const until = performance.now() + ms;
                while (performance.now() < until);
              },
              true,
            );
        }, SLOW_EVENT_MS);
        await scenario.drive(page, 0);
        // A route change comes from no click or key press, so nothing slows it. Every other point
        // has to carry the slowdown, or it was recorded only because the machine happened to be slow.
        const atLeast = name === "nav.route" ? 0 : SLOW_EVENT_MS;
        await expect
          .poll(async () => {
            await idle(page);
            const points = await demoPoints(page);
            return points.some((p) => p.action === name && p.durationMs >= atLeast);
          })
          .toBe(true);
      });
    }
  }
});
