import { expect, test } from "@playwright/test";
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
// Past this the machine is too busy for a timing to mean anything, so the check fails.
const MAX_SLOWDOWN = 4;

const BUDGET_MS: Record<Room, { desktopCold: number; desktopWarm: number; phoneCold: number }> = {
  spending: { desktopCold: 260, desktopWarm: 245, phoneCold: 3_480 },
  transactions: { desktopCold: 290, desktopWarm: 290, phoneCold: 4_150 },
  wealth: { desktopCold: 200, desktopWarm: 185, phoneCold: 3_270 },
};

for (const room of Object.keys(BUDGET_MS) as Room[]) {
  test(`${room} shows its first figure within the first load budgets`, async ({
    browser,
    baseURL,
  }) => {
    const url = baseURL ?? "";
    // Load on this machine stretches wall time. Each load is divided by how much slower a fixed
    // CPU spin or blank page load ran than when idle, measured right before and right after that load. Never below 1.
    const check = async (
      label: string,
      load: typeof coldLoad,
      profile: typeof DESKTOP,
      budgetMs: number,
    ) => {
      const times: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const before = await machineSlowdown(browser);
        const ms = await load(browser, profile, "chromium", url, room);
        const slowdown = Math.max(before, await machineSlowdown(browser));
        expect(slowdown, `${label}: machine slowdown`).toBeLessThanOrEqual(MAX_SLOWDOWN);
        times.push(ms / slowdown);
      }
      expect(median(times), label).toBeLessThanOrEqual(budgetMs * TOLERANCE);
    };
    const budget = BUDGET_MS[room];
    await check("desktop cold", coldLoad, DESKTOP, budget.desktopCold);
    await check("desktop warm", warmLoad, DESKTOP, budget.desktopWarm);
    await check("phone cold", coldLoad, PHONE, budget.phoneCold);
  });
}
