import { expect, test } from "@playwright/test";
import { coldLoad, DESKTOP, PHONE, type Room, warmLoad } from "./firstLoad.ts";
import { watchMachineLoad } from "./machineLoad.ts";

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
    const machine = await watchMachineLoad(browser);
    // Each run is judged as if the machine were idle: the stubbed API wait is a timer that load
    // does not stretch, so it stays as it is and only the rest is divided by how much slower
    // the browser ran, read just before and just after the run. An idle machine reads 1.
    // The fastest of the runs is the one the least outside noise got into: other work on the
    // machine only ever adds time. A real slowdown in the app moves every run, so it still shows.
    const runs = async (load: typeof coldLoad, profile: typeof DESKTOP) => {
      const times: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const before = await machine.read();
        const ms = await load(browser, profile, "chromium", url, room);
        const slower = Math.max(before, await machine.read());
        times.push(profile.apiMs + (ms - profile.apiMs) / slower);
      }
      return Math.min(...times);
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
    await machine.close();
  });
}
