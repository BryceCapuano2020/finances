import { expect, type Page, test } from "@playwright/test";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const RETURN = "https://atlas.example.com/oauth/callback";

const request = (write: boolean) => ({
  id: "req1",
  client_id: "agent2",
  client_name: "Atlas",
  redirect_uri: RETURN,
  scopes: write ? ["ledger:read", "ledger:write"] : ["ledger:read"],
  write_requested: write,
  tool_counts: { read: 7, write: 9 },
});

const open = async (page: Page, write = false, status = 200, earlier: object | null = null) => {
  const posted: unknown[] = [];
  await page.route("**/api/connections/requests/req1", async (route) => {
    if (route.request().method() === "POST") {
      posted.push(route.request().postDataJSON());
      return route.fulfill({
        json: { connection_id: "c1", redirectTo: `${RETURN}?code=abc` },
      });
    }
    return status === 200
      ? route.fulfill({ json: { ...request(write), earlier } })
      : route.fulfill({ status, json: { error: "request not found or expired" } });
  });
  await page.route("https://atlas.example.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Back in the agent</p>" }),
  );
  await page.goto("/connect/req1");
  return posted;
};

test.describe("consent page", () => {
  test("shows the agent, return address and read grant outside the shell", async ({ page }) => {
    await open(page);
    await expect(page.locator("h1")).toHaveText("Atlas");
    await expect(page.getByText(RETURN)).toBeVisible();
    await expect(page.getByText("Always on")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Allow write" })).not.toBeChecked();
    await expect(page.locator(".shell, .nav")).toHaveCount(0);
    await expect(page).toHaveTitle("Connect an agent | Ingot");
  });

  for (const [asked, name] of [
    [true, "asked for write"],
    [false, "did not ask"],
  ] as const)
    test(`Write says Optional and starts unticked when the agent ${name}`, async ({ page }) => {
      await open(page, asked);
      const box = page.getByRole("checkbox", { name: "Allow write" });
      await expect(page.getByText("Optional", { exact: true })).toBeVisible();
      await expect(box).not.toBeChecked();
      await page.getByText("Edit transactions, rules and budgets.").click();
      await expect(box).toBeChecked();
    });

  test("Allow with write ticked posts the choice and follows the redirect", async ({ page }) => {
    const posted = await open(page, true);
    await page.getByText("Edit transactions, rules and budgets.").click();
    await expect(page.getByRole("checkbox", { name: "Allow write" })).toBeChecked();
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("Back in the agent")).toBeVisible();
    expect(page.url()).toBe(`${RETURN}?code=abc`);
    expect(posted).toEqual([{ allow: true, write: true, redirect_uri: RETURN }]);
  });

  test("Allow without write grants read only", async ({ page }) => {
    const posted = await open(page);
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("Back in the agent")).toBeVisible();
    expect(posted).toEqual([{ allow: true, write: false, redirect_uri: RETURN }]);
  });

  const earlier = (ids: string[], write: boolean) => ({
    ids,
    since: "2026-03-04T12:00:00Z",
    write,
  });
  const ending = (page: Page) => page.getByRole("checkbox", { name: /earlier connection/ });
  const allowed = async (page: Page) => {
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("Back in the agent")).toBeVisible();
  };

  test("has no row when there is no earlier connection", async ({ page }) => {
    await open(page);
    await expect(page.locator("h1")).toHaveText("Atlas");
    await expect(ending(page)).toHaveCount(0);
  });

  test("offers to end one earlier connection, ticked", async ({ page }) => {
    const posted = await open(page, false, 200, earlier(["c1"], true));
    await expect(page.getByText("End earlier connection", { exact: true })).toBeVisible();
    await expect(page.getByText("Since Mar 4, can write")).toBeVisible();
    await expect(ending(page)).toBeChecked();
    await allowed(page);
    expect(posted).toEqual([
      { allow: true, write: false, redirect_uri: RETURN, end_earlier: ["c1"] },
    ]);
  });

  test("ends nothing when the person unticks it", async ({ page }) => {
    const posted = await open(page, false, 200, earlier(["c1", "c2"], false));
    await expect(page.getByText("Since Mar 4, read only")).toBeVisible();
    await page.getByText("End 2 earlier connections").click();
    await expect(ending(page)).not.toBeChecked();
    await allowed(page);
    expect(posted).toEqual([{ allow: true, write: false, redirect_uri: RETURN }]);
  });

  test("Deny ends nothing", async ({ page }) => {
    const posted = await open(page, false, 200, earlier(["c1"], true));
    await page.getByRole("button", { name: "Deny" }).click();
    await expect(page.getByText("Back in the agent")).toBeVisible();
    expect(posted).toEqual([{ allow: false, write: false, redirect_uri: RETURN }]);
  });

  test("no address parameter ticks the box", async ({ page }) => {
    const posted = await open(page, true);
    await page.goto("/connect/req1?write=true&scope=ledger%3Awrite&allow=true#write=true");
    await expect(page.getByRole("checkbox", { name: "Allow write" })).not.toBeChecked();
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("Back in the agent")).toBeVisible();
    expect(posted).toEqual([{ allow: true, write: false, redirect_uri: RETURN }]);
  });

  test("Deny never grants write, even when ticked", async ({ page }) => {
    const posted = await open(page, true);
    await page.getByText("Edit transactions, rules and budgets.").click();
    await page.getByRole("button", { name: "Deny" }).click();
    await expect(page.getByText("Back in the agent")).toBeVisible();
    expect(posted).toEqual([{ allow: false, write: false, redirect_uri: RETURN }]);
  });

  test("Details lists what each grant covers", async ({ page }) => {
    await open(page);
    await page.getByText("Details").click();
    await expect(page.getByText("Read covers 7 tools")).toBeVisible();
    await expect(page.getByText("Write covers 9 tools")).toBeVisible();
  });

  test("an expired request says so and offers no Allow", async ({ page }) => {
    await open(page, false, 404);
    await expect(page.locator("h1")).toHaveText("Request expired");
    await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
  });

  test("a failed answer keeps the page and shows the error", async ({ page }) => {
    await open(page);
    await page.route("**/api/connections/requests/req1", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 401, json: { error: "Access identity required" } })
        : route.fallback(),
    );
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByRole("alert")).toHaveText("Access identity required");
    await expect(page.getByRole("button", { name: "Allow" })).toBeEnabled();
  });
});

for (const size of SIZES) {
  test(`consent page fits at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, true);
    await expect(page.locator("h1")).toHaveText("Atlas");
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(fits).toBe(true);
    for (const name of ["Deny", "Allow"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      expect(box?.height).toBeGreaterThanOrEqual(36);
    }
  });
}
