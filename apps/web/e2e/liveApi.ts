import type { Page, Route } from "@playwright/test";
import {
  DEMO_TODAY,
  demoNetWorth,
  demoPlaidItems,
  demoSavedFilters,
  demoSnapshot,
  demoSyncs,
} from "../src/fixtures.ts";

type Handler = (route: Route) => Promise<void> | void;

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

export const fakeGet = (path: string): unknown => {
  if (path === "/api/snapshot") return demoSnapshot();
  if (path === "/api/transactions") return demoSnapshot().transactions;
  if (path === "/api/transactions/total") return null;
  if (path === "/api/sync-status") return demoSyncs();
  if (path === "/api/plaid/items") return { items: demoPlaidItems() };
  if (path === "/api/saved-filters") return demoSavedFilters();
  if (path === "/api/insights") return [];
  if (path === "/api/net-worth") return demoNetWorth();
  if (path === "/api/account-history") return [];
  return {};
};

export const serve: Handler = (r) => r.fulfill(json(fakeGet(new URL(r.request().url()).pathname)));

// A fake clock replaces performance.now, which then drifts from the browser's own timeline by an
// amount that grows under load. Event timing entries use the browser's timeline, so a run that
// measures action timing asks for "shifted": only the date moves, every timer and performance.now
// stay real.
export type LiveClock = "fake" | "shifted";

const shiftDate = async (page: Page, time: Date) => {
  await page.addInitScript((target: number) => {
    const Real = Date;
    const shift = target - Real.now();
    const shifted = () => Real.now() + shift;
    const Shifted = new Proxy(Real, {
      construct: (_, args: unknown[]) =>
        args.length === 0
          ? new Real(shifted())
          : new (Real as new (...a: unknown[]) => Date)(...args),
      apply: () => new Real(shifted()).toString(),
      get: (_, key) => (key === "now" ? shifted : Reflect.get(Real, key)),
    });
    window.Date = Shifted as DateConstructor;
  }, time.getTime());
};

export const openLive = async (
  page: Page,
  route: string,
  overrides: Record<string, Handler> = {},
  clock: LiveClock = "fake",
  waitUntil: "load" | "commit" = "load",
) => {
  const time = new Date(`${DEMO_TODAY}T12:00:00Z`);
  if (clock === "shifted") await shiftDate(page, time);
  else await page.clock.install({ time });
  await page.route("**/api/**", async (r) => {
    const { pathname } = new URL(r.request().url());
    const custom = overrides[`${r.request().method()} ${pathname}`];
    if (custom) await custom(r);
    else await serve(r);
  });
  await page.goto(`/#${route}`, { waitUntil });
};

export const respond =
  (status: number, body: unknown = {}): Handler =>
  (r) =>
    r.fulfill({ status, ...json(body) });
