import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { DEMO_TODAY, demoPlaidItems, demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

export const NOW = `${DEMO_TODAY}T12:00:00Z`;
export const base = demoSnapshot();
export const charge = base.transactions.find(
  (t) => t.amountCents < 0 && !t.pending && !t.splits && t.date < DEMO_TODAY,
);
if (!charge) throw new Error("demo has no plain charge");

export const row = (id: string, merchant: string, more: Partial<typeof charge> = {}) => ({
  ...charge,
  id,
  merchant,
  rawDescription: merchant.toUpperCase(),
  date: DEMO_TODAY,
  notes: "",
  pending: false,
  reviewed: true,
  ...more,
});

export const arrival = row("plaid:arrival", "Example Kiosk");

export const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export interface Bank {
  rows: (typeof charge)[];
  syncing: boolean;
  syncedAt: string | null;
  syncs: number;
  patches: { id: string; body: Record<string, unknown> }[];
  release: () => Promise<void>;
}

interface Options {
  route?: string;
  rows?: (typeof charge)[];
  syncing?: boolean;
  brings?: (rows: (typeof charge)[]) => (typeof charge)[];
  answer?: (route: Route) => Promise<void> | void;
}

export const openBank = async (page: Page, options: Options = {}): Promise<Bank> => {
  let held: Route | null = null;
  let arrived = () => {};
  let waiting = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const bank: Bank = {
    rows: [...(options.rows ?? []), ...base.transactions],
    syncing: options.syncing ?? false,
    syncedAt: null,
    syncs: 0,
    patches: [],
    release: async () => {
      await waiting;
      const route = held;
      held = null;
      waiting = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      bank.rows = (options.brings ?? ((rows) => [arrival, ...rows]))(bank.rows);
      bank.syncedAt = NOW;
      if (route) await json(route, { status: "done", ok: true, error: null, runs: [] });
    },
  };
  const items = () =>
    demoPlaidItems().map((i) =>
      bank.syncedAt && i.status === "live" && !i.error ? { ...i, lastSyncedAt: bank.syncedAt } : i,
    );
  await openLive(page, options.route ?? "/spending", {
    "GET /api/snapshot": (r) => json(r, { ...base, transactions: bank.rows }),
    "GET /api/transactions": (r) => {
      const query = new URL(r.request().url()).searchParams;
      const [date = "9", id = ""] = query.get("before")?.split("|") ?? [];
      const older = bank.rows
        .toSorted((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .filter((t) => t.date < date || (t.date === date && t.id < id))
        .filter((t) => t.merchant.includes(query.get("text") ?? ""));
      return json(r, older.slice(0, Number(query.get("limit") ?? older.length)));
    },
    "GET /api/plaid/items": (r) =>
      json(r, { items: items(), ...(bank.syncing && { syncing: true }) }),
    "POST /api/plaid/sync": async (r) => {
      bank.syncs += 1;
      if (options.answer) return options.answer(r);
      held = r;
      arrived();
    },
  });
  await page.route("**/api/transactions/*", async (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    const id = decodeURIComponent(new URL(r.request().url()).pathname.split("/").at(-1) ?? "");
    const body = r.request().postDataJSON() as Record<string, unknown>;
    bank.patches.push({ id, body });
    if (!bank.rows.some((t) => t.id === id)) return json(r, { error: "not found" }, 404);
    bank.rows = bank.rows.map((t) => (t.id === id ? { ...t, ...body } : t));
    return json(
      r,
      bank.rows.find((t) => t.id === id),
    );
  });
  return bank;
};

export const button = (page: Page): Locator =>
  page.getByRole("button", { name: "Refresh", exact: true }).first();

const shared = (page: Page) => page.locator(".btn.refresh").first();

export const running = async (page: Page) => {
  await expect(shared(page)).toHaveAttribute("aria-busy", "true");
  await expect(shared(page)).toHaveAttribute("aria-disabled", "true");
};
export const resting = async (page: Page) => {
  await expect(shared(page)).not.toHaveAttribute("aria-busy");
  await expect(shared(page)).toHaveAttribute("aria-disabled", "true");
};
export const ready = (page: Page) => expect(shared(page)).toHaveAttribute("aria-disabled", "false");

export const narrow = (page: Page) => (page.viewportSize()?.width ?? 1280) <= 900;

const go = (page: Page, hash: string) =>
  page.evaluate((to) => {
    window.location.hash = to;
  }, hash);

export const press = async (page: Page) => {
  if (!narrow(page)) return button(page).click();
  const back = await page.evaluate(() => window.location.hash);
  await go(page, "#/settings/connections");
  await button(page).click();
  await go(page, back);
};

export const pill = (page: Page) => page.locator(".sync-pill:visible");

export const followed = (page: Page) =>
  expect
    .poll(async () => {
      await page.clock.fastForward(5_000);
      return pill(page).innerText();
    })
    .toBe("now");

export const rowOf = (page: Page, id: string) => page.locator(`[data-tx-id="${id}"]`);

// A day box the browser has not drawn yet has an estimated height, so a position read right after
// a scroll can still change. "stable" waits for two real frames with the same box. The page's own
// frames run on the fake clock, so they cannot be used for this.
export const settled = async (row: Locator) =>
  (await row.elementHandle())?.waitForElementState("stable");

export const openRow = async (page: Page, id: string) => {
  await rowOf(page, id).locator(".tx-main").click();
  await expect(page.getByRole("button", { name: "Close details" })).toBeVisible();
};

export const many = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    row(`plaid:many-${String(i).padStart(4, "0")}`, "Corner Grocer", { date: "2026-12-09" }),
  );

export const holdNext = async (page: Page, matches: (url: URL) => boolean) => {
  let held: Route | null = null;
  let taken = false;
  await page.route(matches, (r) => {
    if (taken) return r.fallback();
    taken = true;
    held = r;
  });
  return {
    waiting: () => expect.poll(() => held !== null).toBe(true),
    answer: (body: unknown) => json(held as unknown as Route, body),
  };
};

export const palette = async (page: Page, text: string) => {
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await input.press("Enter");
};
