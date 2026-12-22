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
};
