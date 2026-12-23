import { expect, type Page, type Route, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const JSON_PATH = "/api/data/export.json";
const CSV_PATH = "/api/data/transactions.csv";
const FILES = [
  ["Export all data as JSON", JSON_PATH],
  ["Export transactions as CSV", CSV_PATH],
] as const;

const button = (page: Page) => page.getByRole("button", { name: FILES[0][0] });

const downloadsOf = (page: Page) => {
  const paths: string[] = [];
  page.on("download", (d) => paths.push(new URL(d.url()).pathname));
  return paths;
};

const failing = async (page: Page, answer: (r: Route) => Promise<void> | void) => {
  await openLive(page, "/settings/data", { [`GET ${JSON_PATH}`]: answer });
  return downloadsOf(page);
};

test("Data is the last settings page, with a row for each file", async ({ page }) => {
  await openDemo(page, "/settings/data");
  await expect(page.locator(".roomhead .segmented a").last()).toHaveText("Data");
  await expect(page).toHaveTitle("Data | Settings | Ingot");
  const rows = page.getByRole("region", { name: "Export" }).locator(".row-between");
  await expect(rows).toHaveText(["All dataJSON", "TransactionsCSV"]);
});

test("the demo has nothing to export", async ({ page }) => {
  await openDemo(page, "/settings/data");
  for (const [name] of FILES) await expect(page.getByRole("button", { name })).toBeDisabled();
});

for (const width of [1440, 390]) {
  test(`downloads both files by mouse and keyboard at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLive(page, "/settings/data", {
      [`GET ${JSON_PATH}`]: respond(200),
      [`GET ${CSV_PATH}`]: respond(200),
    });
    for (const [name, path] of FILES) {
      const control = page.getByRole("button", { name });
      for (const press of [
        () => control.click(),
        async () => {
          await control.focus();
          await page.keyboard.press("Enter");
        },
      ]) {
        const download = page.waitForEvent("download");
        await press();
        expect(new URL((await download).url()).pathname).toBe(path);
        await page.clock.runFor(3000);
        await expect(control).not.toHaveAttribute("aria-disabled", "true");
      }
    }
  });
}

const FAILURES: [string, (r: Route) => Promise<void> | void, string][] = [
  ["a 500", respond(500, { error: "internal error" }), "Could not export"],
  [
    "a redirect to sign-in",
    (r) => r.fulfill({ status: 302, headers: { location: "https://signin.example/login" } }),
    "Access expired",
  ],
  [
    "a sign-in page",
    (r) => r.fulfill({ contentType: "text/html", body: "<p>Sign in</p>" }),
    "Access expired",
  ],
  ["a dropped connection", (r) => r.abort("connectionreset"), "Offline"],
];

for (const [title, answer, message] of FAILURES) {
  test(`says so on ${title} and saves no file`, async ({ page }) => {
    const downloads = await failing(page, answer);
    await button(page).click();
    await expect(page.locator(".toast-region")).toContainText(message);
    await expect(button(page)).not.toHaveAttribute("aria-disabled", "true");
    expect(downloads).toEqual([]);
  });
}

test("a double press starts one download", async ({ page }) => {
  let asked = 0;
  const downloads = await failing(page, (r) => {
    asked += 1;
    return respond(200)(r);
  });
  await button(page).dblclick();
  await expect(button(page)).toHaveAttribute("aria-disabled", "true");
  await button(page).click({ force: true });
  await expect.poll(() => downloads).toEqual([JSON_PATH]);
  expect(asked).toBe(1);
});
