import type { Browser } from "@playwright/test";

// How many times slower than an idle machine this browser is running right now.
//
// A budget in milliseconds is a promise about the app on a machine that is not busy. When other
// processes share the cores, every task takes longer by the share the browser loses, and the
// app is not at fault. This spins a fixed loop on a blank page and compares the wall time with
// the CPU time the same thread was given: 1 means a free core, 3 means it got a third of one.
// Chromium only, since it reads the thread's CPU time over CDP. Other engines report 1.
const SPIN_ITERATIONS = 6e6;
const SAMPLES = 6;

const cpuSeconds = (metrics: { name: string; value: number }[]): number =>
  metrics.find((m) => m.name === "ThreadTime")?.value ?? 0;

export interface MachineLoad {
  /** Reads the load now: the worst of a few spins, never below 1. */
  read: () => Promise<number>;
  close: () => Promise<void>;
}

export const watchMachineLoad = async (browser: Browser): Promise<MachineLoad> => {
  if (browser.browserType().name() !== "chromium") {
    return { read: async () => 1, close: async () => {} };
  }
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const spin = () =>
    page.evaluate((n) => {
      const start = performance.now();
      let x = 0;
      for (let k = 0; k < n; k++) x = (x * 31 + k) | 0;
      return { wall: performance.now() - start, x };
    }, SPIN_ITERATIONS);
  // The first pass runs cold code, so it is not a fair baseline. Drop it.
  await spin();
  return {
    read: async () => {
      let worst = 1;
      for (let i = 0; i < SAMPLES; i++) {
        const before = cpuSeconds((await cdp.send("Performance.getMetrics")).metrics);
        const { wall } = await spin();
        const cpu =
          (cpuSeconds((await cdp.send("Performance.getMetrics")).metrics) - before) * 1000;
        if (cpu > 0) worst = Math.max(worst, wall / cpu);
      }
      return worst;
    },
    close: () => page.close(),
  };
};
