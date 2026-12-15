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

const defaults = (path: string): unknown => {
  if (path === "/api/snapshot") return demoSnapshot();
  if (path === "/api/transactions") return demoSnapshot().transactions;
  if (path === "/api/sync-status") return demoSyncs();
  if (path === "/api/plaid/items") return { items: demoPlaidItems() };
  if (path === "/api/saved-filters") return demoSavedFilters();
  if (path === "/api/insights") return [];
  if (path === "/api/net-worth") return demoNetWorth();
  if (path === "/api/account-history") return [];
  return {};
};

export const serve: Handler = (r) => r.fulfill(json(defaults(new URL(r.request().url()).pathname)));

export const openLive = async (
  page: Page,
  route: string,
  overrides: Record<string, Handler> = {},
) => {
  await page.clock.install({ time: new Date(`${DEMO_TODAY}T12:00:00Z`) });
  await page.route("**/api/**", async (r) => {
    const { pathname } = new URL(r.request().url());
    const custom = overrides[`${r.request().method()} ${pathname}`];
    if (custom) await custom(r);
    else await serve(r);
  });
  await page.goto(`/#${route}`);
};

export const respond =
  (status: number, body: unknown = {}): Handler =>
  (r) =>
    r.fulfill({ status, ...json(body) });
