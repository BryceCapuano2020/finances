import { expect, type Locator, type Page } from "@playwright/test";

export const ROUTES = [
  "/spending",
  "/spending/transactions",
  "/review",
  "/budget",
  "/spending?view=cashflow",
  "/wealth",
  "/settings/categories",
  "/settings/rules",
  "/settings/connections",
];

// The Review spent preview is worked out after the hover has painted. Waiting two frames before
// reading whether it showed keeps a card with no change from looking like one still working.
export const previewSettled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

// WebKit reports a goto as interrupted when the app rewrites its own hash while loading. The page
// is loading anyway, so ignore only that error and wait for the page itself.
const gotoLoading = (page: Page, url: string) =>
  page.goto(url, { waitUntil: "commit" }).then(
    () => undefined,
    (error: Error) => {
      if (!/interrupted by another navigation/.test(error.message)) throw error;
    },
  );

export const openDemo = async (page: Page, route: string, mode = "") => {
  await gotoLoading(page, `/?demo${mode && `=${mode}`}#${route}`);
  await page.locator("main h1").waitFor();
};

// Row keys (j, r, c) are bound once the rows render, so a key pressed on the heading alone can
// land before they exist.
export const openTransactionRows = async (page: Page, route = "/spending/transactions") => {
  await openDemo(page, route);
  await expect(page.locator(".tx-block").first()).toBeVisible();
};

export const openUnplanned = async (page: Page, route: string) => {
  await gotoLoading(page, `/?demo=no-plan#${route}`);
  await page.locator("main h1").waitFor();
};

export const openNetInDemo = async (page: Page, route: string) => {
  await gotoLoading(page, `/?demo=net-in#${route}`);
  await page.locator("main h1").waitFor();
};

export const goTo = (page: Page, route: string) =>
  page.evaluate((hash) => {
    window.location.hash = hash;
  }, route);

export const reviewCount = async (page: Page): Promise<number> => {
  const text = await page
    .getByText(/\d+ to review/)
    .first()
    .innerText();
  return Number(text.match(/\d+/)?.[0]);
};

export const pick = async (scope: Page | Locator, label: string, option: string) => {
  await scope
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .first()
    .click();
  await scope
    .locator(".menu-popover")
    .getByRole("button", { name: new RegExp(`^${option}`) })
    .first()
    .click();
};

export const settledText = async (locator: Locator): Promise<string> => {
  await expect(locator).not.toHaveText(/^\s*[-\u2212]?\s*$/);
  return locator.innerText();
};

export const flexibleCents = (text: string): number => {
  const n = Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100);
  return text.trim().startsWith("+") ? -n : n;
};

export const flexibleRowSums = async (page: Page): Promise<{ spent: number; avg: number }> => {
  const rows = page.locator('section.card[aria-label="Flexible"] tbody tr');
  await expect(rows.first()).toBeVisible();
  const sum = async (nth: number) =>
    (await rows.locator(`td:nth-child(${nth})`).allInnerTexts()).reduce(
      (total, t) => total + flexibleCents(t),
      0,
    );
  return { spent: await sum(3), avg: await sum(4) };
};

export const outlastToast = async (page: Page) => {
  await expect(page.locator(".toast")).toBeVisible();
  await page.clock.runFor(10_500);
};
