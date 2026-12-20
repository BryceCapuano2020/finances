import type { Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import {
  DEMO_TODAY,
  demoNetWorth,
  demoPlaidItems,
  demoSavedFilters,
  demoSnapshot,
  demoSyncs,
} from "../src/fixtures.ts";

export const ROOMS = {
  spending: { route: "/spending", figure: ".hero-number" },
  transactions: { route: "/spending/transactions", figure: ".tx-block" },
  wealth: { route: "/wealth", figure: ".networth .num.value" },
} as const;

export type Room = keyof typeof ROOMS;

interface Profile {
  name: string;
  options: BrowserContextOptions;
  cpuSlowdown: number;
  apiMs: number;
  network?: { latency: number; downloadThroughput: number; uploadThroughput: number };
}

export const DESKTOP: Profile = {
  name: "desktop",
  options: { viewport: { width: 1280, height: 800 } },
  cpuSlowdown: 1,
  apiMs: 50,
};

export const PHONE: Profile = {
  name: "phone",
  options: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
  cpuSlowdown: 4,
  apiMs: 600,
  network: { latency: 562.5, downloadThroughput: 180_000, uploadThroughput: 84_375 },
};

const apiBodies = (): Record<string, string> => ({
  "/api/snapshot": JSON.stringify(demoSnapshot()),
  "/api/transactions": JSON.stringify(demoSnapshot().transactions),
  "/api/sync-status": JSON.stringify(demoSyncs()),
  "/api/plaid/items": JSON.stringify({ items: demoPlaidItems() }),
  "/api/saved-filters": JSON.stringify(demoSavedFilters()),
  "/api/insights": "[]",
  "/api/net-worth": JSON.stringify(demoNetWorth()),
  "/api/account-history": "[]",
});

const stubApi = ({ bodies, delay }: { bodies: Record<string, string>; delay: number }) => {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    if (!url.pathname.startsWith("/api/")) return real(input, init);
    await new Promise((resolve) => setTimeout(resolve, delay));
    return new Response(bodies[url.pathname] ?? "{}", {
      headers: { "content-type": "application/json" },
    });
  };
};

// Resolves with the time of the first frame that shows the figure. The page hands the test
// this promise, so the test waits on the page's own state and never polls on a timer.
const watchFigure = (selector: string) => {
  const w = window as unknown as { __figure: Promise<number> };
  w.__figure = new Promise<number>((resolve) => {
    const seen = () => Boolean(document.querySelector(selector)?.textContent?.trim());
    const observer = new MutationObserver(() => {
      if (!seen()) return;
      observer.disconnect();
      requestAnimationFrame(() => resolve(performance.now()));
    });
    observer.observe(document, { childList: true, subtree: true, characterData: true });
  });
};

const pinDate = (now: number) => {
  const Real = Date;
  class Pinned extends Real {
    constructor(...args: ConstructorParameters<typeof Date>) {
      super(...((args.length ? args : [now]) as [number]));
    }
    static override now() {
      return now;
    }
  }
  window.Date = Pinned as DateConstructor;
};

const prepareContext = async (context: BrowserContext, profile: Profile, room: Room) => {
  await context.addInitScript(pinDate, Date.parse(`${DEMO_TODAY}T12:00:00Z`));
  await context.addInitScript(stubApi, { bodies: apiBodies(), delay: profile.apiMs });
  await context.addInitScript(watchFigure, ROOMS[room].figure);
};

const throttle = async (page: Page, profile: Profile, engine: string) => {
  if (engine !== "chromium") return;
  const cdp = await page.context().newCDPSession(page);
  if (profile.cpuSlowdown > 1)
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuSlowdown });
  if (profile.network) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, ...profile.network });
  }
};

const loadOnce = async (
  context: BrowserContext,
  profile: Profile,
  engine: string,
  baseURL: string,
  room: Room,
): Promise<number> => {
  const page = await context.newPage();
  await throttle(page, profile, engine);
  await page.goto(`${baseURL}/#${ROOMS[room].route}`);
  const ms = await page.evaluate(
    () => (window as unknown as { __figure: Promise<number> }).__figure,
  );
  await page.close();
  return ms;
};

const WARM_VISITS = 2;

export const coldLoad = async (
  browser: Browser,
  profile: Profile,
  engine: string,
  baseURL: string,
  room: Room,
) => {
  const context = await browser.newContext(profile.options);
  await prepareContext(context, profile, room);
  const result = await loadOnce(context, profile, engine, baseURL, room);
  await context.close();
  return result;
};

export const warmLoad = async (
  browser: Browser,
  profile: Profile,
  engine: string,
  baseURL: string,
  room: Room,
) => {
  const context = await browser.newContext(profile.options);
  await prepareContext(context, profile, room);
  for (let visit = 0; visit < WARM_VISITS; visit++)
    await loadOnce(context, profile, engine, baseURL, room);
  const result = await loadOnce(context, profile, engine, baseURL, room);
  await context.close();
  return result;
};

export const median = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

const SPIN_ITERATIONS = 60_000_000;
// Wall time of the spin on an idle machine (measured 94 to 97 ms over 6 runs).
const IDLE_SPIN_MS = 96;

const spinMs = (iterations: number) => {
  const start = performance.now();
  let sum = 0;
  for (let i = 0; i < iterations; i++) sum += Math.sqrt(i);
  return sum < 0 ? -1 : performance.now() - start;
};

// Median wall time of a blank page load and one frame on an idle machine (measured 20 to 22 ms).
const IDLE_PROBE_MS = 21;
const PROBE_LOADS = 7;

// A page load hops between the test runner, browser and renderer processes, so busy cores delay it
// more than they delay one CPU spin. This times a blank page load, which has the same hops.
const probeMs = async (browser: Browser): Promise<number> => {
  const times: number[] = [];
  for (let i = 0; i < PROBE_LOADS; i++) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const start = performance.now();
      await page.goto("data:text/html,<p>x</p>");
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(0))));
      times.push(performance.now() - start);
    } finally {
      await context.close();
    }
  }
  return median(times);
};

/**
 * How much slower this machine is than idle right now: the larger of a fixed CPU spin and a blank
 * page load, each against its idle time. Never below 1.
 */
export const machineSlowdown = async (browser: Browser): Promise<number> => {
  const page = await browser.newPage();
  try {
    const times: number[] = [];
    for (let i = 0; i < 3; i++) times.push(await page.evaluate(spinMs, SPIN_ITERATIONS));
    const spin = median(times) / IDLE_SPIN_MS;
    return Math.max(1, spin, (await probeMs(browser)) / IDLE_PROBE_MS);
  } finally {
    await page.close();
  }
};
