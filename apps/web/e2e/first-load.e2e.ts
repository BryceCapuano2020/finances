import { expect, test } from "@playwright/test";
import { coldLoad, DESKTOP, median, PHONE, type Room, warmLoad } from "./firstLoad.ts";

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const RUNS = 3;
const TOLERANCE = 1.5;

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
    const runs = async (load: typeof coldLoad, profile: typeof DESKTOP) => {
      const times: number[] = [];
      for (let i = 0; i < RUNS; i++)
        times.push(await load(browser, profile, "chromium", url, room));
      return median(times);
    };
    const budget = BUDGET_MS[room];
    expect(await runs(coldLoad, DESKTOP), "desktop cold").toBeLessThanOrEqual(
      budget.desktopCold * TOLERANCE,
    );
    expect(await runs(warmLoad, DESKTOP), "desktop warm").toBeLessThanOrEqual(
      budget.desktopWarm * TOLERANCE,
    );
    expect(await runs(coldLoad, PHONE), "phone cold").toBeLessThanOrEqual(
      budget.phoneCold * TOLERANCE,
    );
  });
}
