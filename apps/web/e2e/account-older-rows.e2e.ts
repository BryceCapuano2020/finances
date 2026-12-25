import {
  accountTransactions,
  addDays,
  addMonths,
  DEMO_TODAY,
  daysBetween,
  demoSnapshot,
  formatDollars,
  monthOf,
  type Snapshot,
  windowed,
} from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { current } from "./accountPageSuite.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });

const MONTH = monthOf(DEMO_TODAY);
const FROM = `${addMonths(MONTH, -12)}-01`;
const demo = demoSnapshot();
const sample = demo.transactions.find((t) => t.accountId === "checking" && t.amountCents < 0);
if (!sample) throw new Error("no sample row");

const row = (accountId: string, date: string, n: number) => ({
  ...sample,
  id: `${accountId}-${date}`,
  accountId,
  date,
  merchant: `Kiosk ${n}`,
  rawDescription: `KIOSK ${n}`,
  amountCents: -100 * n,
  pending: false,
});

const months = (back: number[]) => back.map((n) => `${addMonths(MONTH, -n)}-03`);

const household = (accountId: string, back: number[]): Snapshot => ({
  ...demo,
  transactions: [
    ...demo.transactions.filter((t) => t.accountId !== accountId),
    ...months(back).map((date, i) => row(accountId, date, i + 1)),
  ].sort((a, b) => b.date.localeCompare(a.date)),
});

const QUIET = household("savings", [1, 2, 14, 15, 26, 27, 30, 31, 32, 33, 34, 35]);
const OLD_ONLY = household("savings", [30, 31]);

type Answer = (route: Route, read: Snapshot) => Promise<void> | void;

const served: Answer = (r, read) => r.fulfill({ json: read });

const open = async (page: Page, full: Snapshot, account = "savings", answer = served) => {
  const reads: { from: string; to: string }[] = [];
  await openLive(page, `/wealth/account/${account}`, {
    "GET /api/snapshot": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      const from = asked.get("from") ?? FROM;
      const to = asked.get("to") ?? DEMO_TODAY;
      if (daysBetween(from, to) > 731) return r.fulfill({ status: 400, json: {} });
      if (from >= FROM) return r.fulfill({ json: windowed(full, FROM) });
      reads.push({ from, to });
      const upTo = { ...full, transactions: full.transactions.filter((t) => t.date <= to) };
      return answer(r, { ...windowed(upTo, from), asOf: to });
    },
  });
  return reads;
};

const list = (page: Page) => current(page).locator("[data-account-transactions]");
const shown = (page: Page) =>
  list(page)
    .locator("[data-tx-id]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tx-id")));
const latest = (full: Snapshot, account: string) =>
  accountTransactions(full, account)
    .slice(0, 10)
    .map((t) => t.id);
const shot = (name: string) => `test-results/shots/account-older/${name}.png`;

const pictures = async (page: Page, name: string) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await list(page).locator("[data-tx-id]").last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: shot(`${name}-${width}`), fullPage: true });
  }
};

test("a quiet account lists its latest ten from full history", async ({ page }) => {
  await open(page, QUIET);
  await expect.poll(() => shown(page)).toEqual(latest(QUIET, "savings"));
  await pictures(page, "quiet");
});

test("an account with older rows only is not left empty", async ({ page }) => {
  await open(page, OLD_ONLY);
  await expect.poll(() => shown(page)).toEqual(latest(OLD_ONLY, "savings"));
  await pictures(page, "old-only");
});

test("a hidden account lists its older rows", async ({ page }) => {
  const full = {
    ...QUIET,
    accounts: QUIET.accounts.map((a) => (a.id === "savings" ? { ...a, hidden: true } : a)),
  };
  await open(page, full);
  await expect.poll(() => shown(page)).toEqual(latest(full, "savings"));
});

test("an account with ten loaded rows reads nothing more", async ({ page }) => {
  const reads = await open(page, QUIET, "checking");
  await expect(list(page).locator("[data-tx-id]")).toHaveCount(10);
  expect(reads).toEqual([]);
});

test("the older rows show a loading block until they arrive", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await open(page, QUIET, "savings", async (r, read) => {
    await held;
    await served(r, read);
  });
  await expect(list(page).locator(".skeleton")).toBeVisible();
  await expect(list(page).locator("[data-tx-id]")).toHaveCount(2);
  await page.screenshot({ path: shot("loading") });
  release();
  await expect.poll(() => shown(page)).toEqual(latest(QUIET, "savings"));
  await expect(list(page).locator(".skeleton")).toHaveCount(0);
});

test("a failed read says so and keeps the loaded rows", async ({ page }) => {
  await open(page, QUIET, "savings", (r) => r.fulfill({ status: 500, json: {} }));
  await expect(list(page).getByText("Could not load the transactions")).toBeVisible();
  await expect(list(page).locator("[data-tx-id]")).toHaveCount(2);
});

test("an older row opens in Transactions on its day", async ({ page }) => {
  await open(page, QUIET);
  const [, , third] = accountTransactions(QUIET, "savings");
  if (!third) throw new Error("no older row");
  await list(page).locator(`[data-tx-id="${third.id}"] .tx-main`).click();
  await expect(page).toHaveURL(new RegExp(`tx=${third.id}&from=${third.date}&to=${third.date}`));
});

test("history older than one read allows is read in steps that meet", async ({ page }) => {
  const full = household("savings", [1, 40, 41, 70]);
  const reads = await open(page, full);
  await expect.poll(() => shown(page)).toEqual(latest(full, "savings"));
  expect(reads).toHaveLength(3);
  expect(reads.at(-1)?.from).toBe(`${addMonths(MONTH, -70)}-03`);
  expect(reads[1]?.to).toBe(addDays(reads[0]?.from ?? "", -1));
});

test("the read stops once ten rows are listed", async ({ page }) => {
  const full = household("savings", [...Array(11).keys()].map((n) => n + 13).concat(60));
  const reads = await open(page, full);
  await expect.poll(() => shown(page)).toEqual(latest(full, "savings"));
  expect(reads.map((r) => r.to)).toEqual(reads.map(() => DEMO_TODAY));
});

test("two older rows on one day add up as they do with full history", async ({ page }) => {
  const day = `${addMonths(MONTH, -30)}-03`;
  const full = {
    ...OLD_ONLY,
    transactions: [...OLD_ONLY.transactions, { ...row("savings", day, 5), id: "second" }],
  };
  await open(page, full);
  await expect.poll(() => shown(page)).toContain("second");
  const total = accountTransactions(full, "savings")
    .filter((t) => t.date === day)
    .reduce((sum, t) => sum - t.amountCents, 0);
  await expect(list(page).locator(".day-head", { hasText: formatDollars(total) })).toHaveCount(1);
});

test("marking an older row reviewed keeps the older rows on screen", async ({ page }) => {
  const stored: Snapshot = {
    ...OLD_ONLY,
    transactions: OLD_ONLY.transactions.map((t) =>
      t.accountId === "savings" ? { ...t, reviewed: false } : t,
    ),
  };
  let reread = false;
  await open(page, stored, "savings", (r, read) => {
    if (!reread) return served(r, read);
  });
  await page.route("**/api/transactions/*", (r) => {
    reread = true;
    return r.fulfill({ json: {} });
  });
  const ids = latest(stored, "savings");
  await expect.poll(() => shown(page)).toEqual(ids);
  const check = list(page).locator(`[data-tx-id="${ids[0]}"] button[aria-pressed]`);
  await check.click();
  await expect.poll(() => reread).toBe(true);
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => shown(page)).toEqual(ids);
  await expect(list(page).locator(".skeleton")).toHaveCount(0);
});

test("an old charge paid back from another account shows what it cost", async ({ page }) => {
  const day = `${addMonths(MONTH, -30)}-03`;
  const paid = { ...row("checking", `${addMonths(MONTH, -27)}-05`, 1), amountCents: 100 };
  const charge = { ...row("savings", day, 7), id: "dinner" };
  const full: Snapshot = {
    ...OLD_ONLY,
    transactions: [...OLD_ONLY.transactions, charge, { ...paid, id: "repaid" }],
    paybackLinks: [
      {
        id: "link",
        chargeId: "dinner",
        paybackId: "repaid",
        confirmed: true,
      },
    ],
  };
  await open(page, full);
  await expect(list(page).locator('[data-tx-id="dinner"]')).toContainText("$6");
  await expect(list(page).locator('[data-tx-id="repaid"]')).toHaveCount(0);
});

test("an old payment out and its match on another account stay out of the day", async ({
  page,
}) => {
  const day = `${addMonths(MONTH, -30)}-03`;
  const move = (accountId: string, id: string, cents: number, pfc: string) => ({
    ...row(accountId, day, 1),
    id,
    categoryId: null,
    amountCents: cents,
    pfcDetailed: pfc,
  });
  const full: Snapshot = {
    ...OLD_ONLY,
    transactions: [
      ...OLD_ONLY.transactions,
      move("savings", "out", -50000, "TRANSFER_OUT_ACCOUNT_TRANSFER"),
      move("checking", "in", 50000, "TRANSFER_IN_ACCOUNT_TRANSFER"),
      { ...row("savings", day, 20), id: "spent" },
    ],
  };
  await open(page, full);
  await expect(list(page).locator('[data-tx-id="out"]')).toBeVisible();
  await expect(list(page).locator(".day-head", { hasText: "$520" })).toHaveCount(0);
});

const DAY_HEADS = /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), [A-Z][a-z]{2} \d{1,2}(, \d{4})?/;

test("a day from another year says which", async ({ page }) => {
  await open(page, QUIET);
  await expect.poll(() => shown(page)).toEqual(latest(QUIET, "savings"));
  const heads = await list(page).locator(".day-head").allTextContents();
  const years = accountTransactions(QUIET, "savings")
    .slice(0, 10)
    .map((t) => (t.date.slice(0, 4) === DEMO_TODAY.slice(0, 4) ? "" : t.date.slice(0, 4)));
  expect(heads.map((h) => DAY_HEADS.exec(h)?.[2]?.slice(2) ?? "")).toEqual(years);
});

test("Transactions names the year of an old day", async ({ page }) => {
  const [, , old] = accountTransactions(QUIET, "savings");
  if (!old) throw new Error("no older row");
  await openLive(page, `/spending/transactions?from=${old.date}&to=${old.date}`, {
    "GET /api/transactions": (r) => r.fulfill({ json: [old] }),
  });
  await expect(page.locator(".day-head")).toContainText(`, ${old.date.slice(0, 4)}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: shot("transactions-390") });
});
