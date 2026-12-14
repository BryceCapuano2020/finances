import type { Page } from "@playwright/test";

const SCRIPT = `window.Plaid = { create: (config) => { window.__plaid = config; return { open: () => { window.__plaidOpen = (window.__plaidOpen || 0) + 1; } }; } };`;

export const stubPlaidLink = (page: Page) =>
  page.route("**/cdn.plaid.com/**", (r) =>
    r.fulfill({ contentType: "application/javascript", body: SCRIPT }),
  );

export const finishLink = (
  page: Page,
  publicToken: string,
  institution: { name: string; institution_id: string },
) =>
  page.evaluate(
    ([token, inst]) =>
      (
        window as unknown as { __plaid: { onSuccess: (t: string, m: unknown) => void } }
      ).__plaid.onSuccess(token, { institution: inst }),
    [publicToken, institution] as const,
  );

export const linkConfig = (page: Page) =>
  page.evaluate(() => (window as unknown as { __plaid?: Record<string, unknown> }).__plaid);
