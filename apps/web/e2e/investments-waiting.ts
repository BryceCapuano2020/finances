import type { Page, Route } from "@playwright/test";
import { DEMO_TODAY, demoInvestments, demoSnapshot } from "../src/fixtures.ts";
import { fakeGet, openLive, respond } from "./liveApi.ts";

const daysAgo = (days: number) =>
  new Date(Date.parse(DEMO_TODAY) - days * 86_400_000).toISOString().slice(0, 10);

export const investmentAccounts = () =>
  demoSnapshot()
    .accounts.filter((a) => a.type === "investment" && !a.hidden)
    .sort((a, b) => a.name.localeCompare(b.name));

export const openWaiting = async (page: Page, missing: string[], days = 3) => {
  const ENDS = daysAgo(days);
  const waits = <T extends { id: string }>(a: T) =>
    missing.includes(a.id)
      ? {
          ...a,
          balanceMissing: "stale",
          updatedAt: `${ENDS}T12:00:00Z`,
          bankLastReportedOn: undefined,
        }
      : a;
  const snapshot = fakeGet("/api/snapshot") as ReturnType<typeof demoSnapshot>;
  const performance = async (route: Route) => {
    const query = new URL(route.request().url()).searchParams;
    const data = demoInvestments(query.get("from") ?? "", query.get("to") ?? "");
    const behind = missing.length > 0;
    await respond(200, {
      ...data,
      asOf: behind ? ENDS : data.asOf,
      ownAccounts: data.ownAccounts.map((r) =>
        missing.includes(r.accountId) ? { ...r, asOf: ENDS } : r,
      ),
    })(route);
  };
  await openLive(page, "/wealth", {
    "GET /api/snapshot": respond(200, { ...snapshot, accounts: snapshot.accounts.map(waits) }),
    "GET /api/investments/performance": performance,
  });
};
