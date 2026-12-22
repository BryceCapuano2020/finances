import { type Browser, expect, test } from "@playwright/test";
import {
  coldLoad,
  DESKTOP,
  machineSlowdown,
  median,
  PHONE,
  type Room,
  warmLoad,
} from "./firstLoad.ts";

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const RUNS = 7;
const TOLERANCE = 1.5;
const EARLY_ROWS_PHONE_MS = 3_500;
const HEADROOM = 0.8;

const BUDGET_MS: Record<Room, { desktopCold: number; desktopWarm: number; phoneCold: number }> = {
  spending: { desktopCold: 260, desktopWarm: 245, phoneCold: 3_480 },
  transactions: { desktopCold: 290, desktopWarm: 290, phoneCold: 4_150 },
  wealth: { desktopCold: 200, desktopWarm: 185, phoneCold: 3_270 },
};

// Load on this machine stretches wall time. Each load is divided by how much slower a fixed
// CPU spin or blank page load ran than when idle, measured right before and right after that load. Never below 1.
// A busy machine only stretches the divisor. It never fails the test by itself.
const medianMs = async (
  browser: Browser,
  baseURL: string,
  room: Room,
  load: typeof coldLoad,
  profile: typeof DESKTOP,
) => {
  const times: number[] = [];
  // One reading serves as the "after" of a load and the "before" of the next, so a busy
  // machine pays for RUNS + 1 readings instead of 2 x RUNS.
  let before = await machineSlowdown(browser);
  for (let i = 0; i < RUNS; i++) {
    const ms = await load(browser, profile, browser.browserType().name(), baseURL, room);
    const after = await machineSlowdown(browser);
    times.push(ms / Math.max(before, after));
    before = after;
  }
  return median(times);
};

for (const room of Object.keys(BUDGET_MS) as Room[]) {
  test(`${room} shows its first figure within the first load budgets`, { tag: "@timing" }, async ({
    browser,
    baseURL,
  }) => {
    const budget = BUDGET_MS[room];
    const check = async (
      label: string,
      load: typeof coldLoad,
      profile: typeof DESKTOP,
      budgetMs: number,
    ) =>
      expect(
        await medianMs(browser, baseURL ?? "", room, load, profile),
        label,
      ).toBeLessThanOrEqual(budgetMs * TOLERANCE);
    await check("desktop cold", coldLoad, DESKTOP, budget.desktopCold);
    await check("desktop warm", warmLoad, DESKTOP, budget.desktopWarm);
    await check("phone cold", coldLoad, PHONE, budget.phoneCold);
  });
}

test("transactions on a phone reads its rows beside the snapshot", { tag: "@timing" }, async ({
  browser,
  baseURL,
}) => {
  const ms = await medianMs(browser, baseURL ?? "", "transactions", coldLoad, PHONE);
  expect(ms, `phone cold ${Math.round(ms)} ms`).toBeLessThanOrEqual(EARLY_ROWS_PHONE_MS);
});

for (const [room, row] of [
  ["spending", "phoneCold"],
  ["transactions", "phoneCold"],
  ["wealth", "phoneCold"],
  ["transactions", "desktopCold"],
  ["wealth", "desktopWarm"],
] as const) {
  test(`${room} ${row} keeps a fifth of its first load budget free`, { tag: "@timing" }, async ({
    browser,
    baseURL,
  }) => {
    const ms = await medianMs(
      browser,
      baseURL ?? "",
      room,
      row === "desktopWarm" ? warmLoad : coldLoad,
      row === "phoneCold" ? PHONE : DESKTOP,
    );
    const limit = BUDGET_MS[room][row] * HEADROOM;
    expect(ms, `${Math.round(ms)} ms of ${limit}`).toBeLessThanOrEqual(limit);
  });
}
