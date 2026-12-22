import { expect, type Page, test } from "@playwright/test";
import { demoConnections } from "../src/fixtureConnections.ts";
import { fakeGet } from "./liveApi.ts";
import { serveApp } from "./writeServer.ts";

interface Staged {
  name: string;
  route: string;
  write: string;
  stage: (page: Page) => Promise<void>;
}

// Every removal that waits behind the Undo toast. Each is sent when the page is left.
const STAGED: Staged[] = [
  {
    name: "a deleted charge",
    route: "/spending/transactions",
    write: "DELETE /api/transactions",
    stage: async (page) => {
      await page.locator('[data-tx-id="t-gear"] .tx-main').click();
      await page.locator(".drawer").getByRole("button", { name: "Delete" }).click();
    },
  },
  {
    name: "a category merge",
    route: "/settings/categories",
    write: "POST /api/categories/",
    stage: async (page) => {
      await page.locator("main h1").waitFor();
      await page.keyboard.press("Control+k");
      const input = page.getByLabel("Search pages, merchants and actions");
      await input.fill("merge restaurants into groceries");
      await expect(page.locator(".palette-list .menu-option").first()).toContainText("Merge");
      await input.press("Enter");
    },
  },
  {
    name: "a dismissed insight",
    route: "/review",
    write: "POST /api/insights/idle/dismiss",
    stage: (page) => page.getByRole("button", { name: "Dismiss Idle cash" }).click(),
  },
  {
    name: "a removed bank",
    route: "/settings/connections",
    write: "DELETE /api/plaid/items/item9",
    stage: (page) =>
      page
        .locator(".brow", { hasText: "Pinecrest Mortgage" })
        .getByRole("button", { name: "Remove" })
        .click(),
  },
  {
    name: "a revoked agent",
    route: "/settings/agents",
    write: "DELETE /api/connections/conn2",
    stage: (page) =>
      page.locator(".ag-row", { hasText: "Atlas" }).getByRole("button", { name: "Revoke" }).click(),
  },
];

const answer = (path: string) => {
  if (path === "/api/insights") return [{ key: "idle", title: "Idle cash", figures: [] }];
  if (path === "/api/connections") return demoConnections();
  return fakeGet(path);
};

// Safari keeps a left page in its back cache and can show it again as it was. Playwright has no
// back cache, so the two events it would fire are dispatched by hand.
const leaveAndComeBack = (page: Page) =>
  page.evaluate(() => {
    for (const type of ["pagehide", "pageshow"]) {
      window.dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
    }
  });

const LEAVES: Record<string, (page: Page, url: string) => Promise<unknown>> = {
  reload: (page) => page.reload(),
  "navigation away": (page, url) => page.goto(`${url}/?demo#/budget`),
};

export const defineLeaveFlushTests = (browser: string) => {
  for (const { name, route, write, stage } of STAGED) {
    for (const [leaving, leave] of Object.entries(LEAVES)) {
      test(`${browser}: ${name} is sent on ${leaving}`, async ({ page }) => {
        const app = await serveApp(answer);
        const sent = () => app.writes.filter((w) => w.startsWith(write));
        try {
          await page.goto(`${app.url}/#${route}`);
          await stage(page);
          await expect(page.locator(".toast").getByRole("button", { name: "Undo" })).toBeVisible();
          expect(sent()).toEqual([]);
          await leave(page, app.url);
          await expect.poll(() => sent().length).toBe(1);
        } finally {
          app.close();
        }
      });
    }

    test(`${browser}: ${name} has no Undo when the page comes back`, async ({ page }) => {
      const app = await serveApp(answer);
      const sent = () => app.writes.filter((w) => w.startsWith(write));
      try {
        await page.goto(`${app.url}/#${route}`);
        await stage(page);
        await expect(page.locator(".toast").getByRole("button", { name: "Undo" })).toBeVisible();
        await leaveAndComeBack(page);
        await expect.poll(() => sent().length).toBe(1);
        await expect(page.locator(".toast")).toHaveCount(0);
      } finally {
        app.close();
      }
    });

    test(`${browser}: ${name} is not sent on reload after Undo`, async ({ page }) => {
      const app = await serveApp(answer);
      try {
        await page.goto(`${app.url}/#${route}`);
        await stage(page);
        await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
        await page.reload();
        await page.locator("main h1").waitFor();
        expect(app.writes.filter((w) => w.startsWith(write))).toEqual([]);
      } finally {
        app.close();
      }
    });
  }

  // Its write is already saved, so Undo still has something to do after the page comes back.
  test(`${browser}: a saved change keeps its Undo when the page comes back`, async ({ page }) => {
    const app = await serveApp(answer);
    try {
      await page.goto(`${app.url}/#/settings/display`);
      await page.locator(".pref-list .switch").first().click();
      const undo = page.locator(".toast").getByRole("button", { name: "Undo" });
      await expect(undo).toBeVisible();
      await leaveAndComeBack(page);
      const saved = app.writes.length;
      await undo.click();
      await expect.poll(() => app.writes.length).toBe(saved + 1);
    } finally {
      app.close();
    }
  });
};
