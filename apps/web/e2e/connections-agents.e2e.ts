import { expect, type Page, test } from "@playwright/test";
import { demoConnections } from "../src/fixtureConnections.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const row = (page: Page, name: string) => page.locator(".ag-row", { hasText: name });

// A cap field to type into once the page has settled: both rows are drawn with the server's cap
// and the route change has finished, so nothing re-renders the row between typing and Enter.
const settledCap = async (page: Page, name: string) => {
  await expect(page.locator(".ag-row")).toHaveCount(2);
  await expect(page.locator(".route-slot[data-hold], .route-ghost")).toHaveCount(0);
  const cap = row(page, name).getByLabel(`Daily cap for ${name}`);
  await expect(cap).toHaveValue("5,000");
  return cap;
};

const live = (page: Page, overrides: Parameters<typeof openLive>[2] = {}) =>
  openLive(page, "/settings/agents", {
    "GET /api/connections": (r) => r.fulfill({ json: demoConnections() }),
    ...overrides,
  });

test.describe("agents page", () => {
  test("sits after Display in the sub-nav with no counts", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    await expect(page.locator("main h1")).toHaveText("Agents");
    const labels = await page.locator(".roomhead .segmented a").allInnerTexts();
    expect(labels).toEqual([
      "Categories",
      "Rules",
      "Connections",
      "Activity",
      "Display",
      "Agents",
      "Data",
    ]);
    await expect(page.locator(".roomhead .segmented a[aria-current='page']")).toHaveText("Agents");
    await expect(page).toHaveTitle("Agents | Settings | Ingot");
    await expect(page.getByText("Apps that read and edit the ledger")).toHaveCount(0);
  });

  test("lists each connection with access, last use and cap", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    await expect(page.locator(".ag-row")).toHaveCount(2);
    const claude = row(page, "Claude");
    await expect(claude).toContainText("Read and write");
    await expect(claude).toContainText("2 min ago");
    await expect(claude).toContainText("Dec 2");
    await expect(claude.locator(".ag-used")).toHaveText("1,240");
    await expect(claude.getByLabel("Daily cap for Claude")).toHaveValue("5,000");
    const atlas = row(page, "Atlas");
    await expect(atlas).toContainText("Read only");
    await expect(atlas.getByLabel("Daily cap for Atlas")).toHaveCount(0);
  });

  test("Details holds the notes", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    await page.getByText("Details").click();
    await expect(page.getByText("A cap counts rows changed since midnight.")).toBeVisible();
  });

  test("Details says access ends in 10 s unless you undo", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    await page.getByText("Details").click();
    await expect(page.getByText("Revoking ends access in 10 s unless you undo.")).toBeVisible();
    await expect(page.getByText("Revoking ends access at once.")).toHaveCount(0);
  });

  test("the Activity link opens Activity filtered to that connection", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    await row(page, "Claude").getByRole("link", { name: "Activity" }).click();
    await expect(page).toHaveURL(/#\/settings\/activity\?connection=conn1$/);
    await expect(page.locator("main h1")).toHaveText("Activity");
  });

  test("a cap change saves with a toast", async ({ page }) => {
    const bodies: unknown[] = [];
    await live(page, {
      "PATCH /api/connections/conn1": (r) => {
        bodies.push(r.request().postDataJSON());
        return r.fulfill({ json: { id: "conn1", daily_row_cap: 6000 } });
      },
    });
    const cap = row(page, "Claude").getByLabel("Daily cap for Claude");
    await cap.fill("6,000");
    await cap.press("Enter");
    await expect(page.locator(".toast")).toContainText("Cap saved");
    expect(bodies).toEqual([{ daily_row_cap: 6000 }]);
    await expect(cap).toHaveValue("6,000");
  });

  test("a cap that is not a number is kept, flagged and sends nothing", async ({ page }) => {
    const bodies: unknown[] = [];
    await live(page, {
      "PATCH /api/connections/conn1": (r) => {
        bodies.push(r.request().postDataJSON());
        return r.fulfill({ json: {} });
      },
    });
    const cap = row(page, "Claude").getByLabel("Daily cap for Claude");
    await cap.fill("many");
    await cap.press("Enter");
    await expect(cap).toHaveValue("many");
    expect(bodies).toEqual([]);
  });

  test("a refused cap shows the server message", async ({ page }) => {
    await live(page, {
      "PATCH /api/connections/conn1": respond(400, { error: "daily_row_cap must be an integer" }),
    });
    const cap = row(page, "Claude").getByLabel("Daily cap for Claude");
    await cap.fill("7000");
    await cap.press("Enter");
    await expect(page.locator(".toast")).toContainText("daily_row_cap must be an integer");
    await expect(cap).toHaveValue("5,000");
  });

  test("a daily cap that is refused says why and keeps the draft", async ({ page }) => {
    const bodies: unknown[] = [];
    await live(page, {
      "PATCH /api/connections/conn1": (r) => {
        bodies.push(r.request().postDataJSON());
        return r.fulfill({ json: {} });
      },
    });
    const cap = await settledCap(page, "Claude");
    await cap.fill("100001");
    await expect(cap).toHaveValue("100001");
    await cap.press("Enter");
    await expect(cap).toHaveValue("100001");
    await expect(cap).toHaveAttribute("aria-invalid", "true");
    await expect(row(page, "Claude").getByRole("alert")).toHaveText("Max 100,000");
    await cap.fill("many");
    await cap.press("Enter");
    await expect(row(page, "Claude").getByRole("alert")).toHaveText("Whole number");
    for (const [typed, message] of [
      ["-5", "0 or more"],
      ["2.5", "Whole number"],
      ["", "Enter a number"],
    ] as const) {
      await cap.fill(typed);
      await cap.press("Enter");
      await expect(row(page, "Claude").getByRole("alert")).toHaveText(message);
    }
    await cap.fill("7000");
    await expect(row(page, "Claude").getByRole("alert")).toHaveCount(0);
    expect(bodies).toEqual([]);
  });

  test("a cap of 0 saves and the row says Paused", async ({ page }) => {
    await live(page, {
      "PATCH /api/connections/conn1": (r) => r.fulfill({ json: { id: "conn1", daily_row_cap: 0 } }),
    });
    const cap = await settledCap(page, "Claude");
    await cap.fill("0");
    await cap.press("Enter");
    await expect(page.locator(".toast")).toContainText("Cap saved");
    await expect(row(page, "Claude").getByText("Paused")).toBeVisible();
  });

  test("a network failure on a cap save reads as offline", async ({ page }) => {
    await live(page, { "PATCH /api/connections/conn1": (r) => r.abort("internetdisconnected") });
    const cap = await settledCap(page, "Claude");
    await cap.fill("7000");
    await expect(cap).toHaveValue("7000");
    await cap.press("Enter");
    await expect(page.locator(".toast")).toHaveText("Offline");
    await expect(page.locator(".toast")).not.toContainText("Failed to fetch");
  });

  test("a failed revoke tells the user", async ({ page }) => {
    await live(page, { "DELETE /api/connections/conn2": respond(500, { error: "down" }) });
    await row(page, "Atlas").getByRole("button", { name: "Revoke" }).click();
    await page.clock.runFor(15_000);
    await expect(page.locator(".toast")).toContainText("Revoke failed");
    await expect(row(page, "Atlas")).toHaveCount(1);
    await expect(row(page, "Atlas")).not.toHaveClass(/revoked/);
  });

  test("buttons and links name their agent", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    const claude = row(page, "Claude");
    await expect(claude.getByRole("button", { name: "Revoke, Claude" })).toBeVisible();
    await expect(claude.getByRole("link", { name: "Activity, Claude" })).toBeVisible();
    await expect(claude).toContainText("Revoke");
  });

  test("a copy that the browser refuses does not say Copied", async ({ page }) => {
    await openLive(page, "/settings/agents", {
      "GET /api/connections": (r) => r.fulfill({ json: [] }),
    });
    await page.locator(".ag-addr").waitFor();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: () => Promise.reject(new Error("denied")) },
        configurable: true,
      });
    });
    await page.getByRole("button", { name: "Copy" }).click();
    await expect(page.getByRole("button", { name: "Not copied" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copied", exact: true })).toHaveCount(0);
  });

  test("Revoke greys the row, and Undo cancels the request", async ({ page }) => {
    const deletes: string[] = [];
    await live(page, {
      "DELETE /api/connections/conn1": (r) => {
        deletes.push("conn1");
        return r.fulfill({ status: 204 });
      },
    });
    await row(page, "Claude").getByRole("button", { name: "Revoke" }).click();
    await expect(row(page, "Claude")).toHaveClass(/revoked/);
    await expect(row(page, "Claude")).toContainText("Revoked");
    await expect(page.locator(".toast")).toContainText("Revoked Claude");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row(page, "Claude")).not.toHaveClass(/revoked/);
    await expect(row(page, "Claude").getByRole("button", { name: "Revoke" })).toBeVisible();
    await page.clock.runFor(30_000);
    expect(deletes).toEqual([]);
  });

  test("the DELETE goes out only when the toast expires", async ({ page }) => {
    const deletes: string[] = [];
    await live(page, {
      "DELETE /api/connections/conn1": (r) => {
        deletes.push("conn1");
        return r.fulfill({ status: 204 });
      },
    });
    await row(page, "Claude").getByRole("button", { name: "Revoke" }).click();
    await page.clock.runFor(2_000);
    expect(deletes).toEqual([]);
    await page.clock.runFor(15_000);
    await expect.poll(() => deletes).toEqual(["conn1"]);
    await expect(page.locator(".ag-row")).toHaveCount(1);
  });

  test("with no connections the empty state shows the server address and Copy", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openLive(page, "/settings/agents", {
      "GET /api/connections": (r) => r.fulfill({ json: [] }),
    });
    await expect(page.getByRole("heading", { name: "No agents connected" })).toBeVisible();
    await expect(page.locator(".ag-empty p")).toHaveCount(0);
    const origin = new URL(page.url()).origin;
    await expect(page.locator(".ag-addr code")).toHaveText(`${origin}/mcp`);
    await page.getByRole("button", { name: "Copy" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/mcp`);
  });

  test("a failed load offers Retry", async ({ page }) => {
    await live(page, { "GET /api/connections": respond(500, { error: "down" }) });
    await expect(page.getByRole("alert")).toContainText("Can't load");
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  });
});

for (const size of SIZES) {
  test.describe(`agents layout at ${size.width}`, () => {
    test.use({ viewport: size });

    test("rows and controls fit the screen", async ({ page }) => {
      await openDemo(page, "/settings/agents");
      await expect(page.locator(".ag-row")).toHaveCount(2);
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(fits).toBe(true);
      for (const control of await page.locator(".ag-row button, .ag-row input").all()) {
        const box = await control.boundingBox();
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      }
      await expect(page.getByRole("link", { name: "Agents", exact: true })).toBeInViewport();
    });

    test("the empty state fits", async ({ page }) => {
      await openLive(page, "/settings/agents", {
        "GET /api/connections": (r) => r.fulfill({ json: [] }),
      });
      await expect(page.locator(".ag-addr")).toBeVisible();
      const box = await page.locator(".ag-addr").boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
    });
  });
}

test.describe("agent dates use the local day", () => {
  test.use({ timezoneId: "Pacific/Honolulu" });
  test("Connected shows the local calendar day", async ({ page }) => {
    await openLive(page, "/settings/agents", {
      "GET /api/connections": (r) =>
        r.fulfill({
          json: [{ ...demoConnections()[0], created_at: "2030-12-08T05:00:00.000Z" }],
        }),
    });
    await expect(page.locator(".ag-row .ag-cell").nth(1)).toContainText("Dec 7");
  });
});

test("each Accounts disclosure names its bank", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const first = page.locator(".brow").first();
  const bank = (await first.locator("b").first().textContent())?.trim() ?? "";
  const toggle = first.locator("button[aria-expanded]");
  await expect(toggle).toHaveAccessibleName(`Accounts, ${bank}`);
  await expect(toggle).toContainText("Accounts");
});
