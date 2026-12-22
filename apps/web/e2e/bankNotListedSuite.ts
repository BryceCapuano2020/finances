import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

// The first cash account at the first linked bank, which the bank has stopped listing.
const marked = () => {
  const base = demoSnapshot();
  const gone = base.accounts.find(
    (a) => a.institution === "Example Bank" && a.type === "cash" && !a.closedOn,
  );
  if (!gone) throw new Error("demo has no cash account at Example Bank");
  return {
    gone,
    snapshot: {
      ...base,
      accounts: base.accounts.map((a) =>
        a.id === gone.id ? { ...a, source: "plaid" as const, bankLastReportedOn: "2030-12-01" } : a,
      ),
    },
  };
};

const open = async (page: Page, route: string) => {
  const { gone, snapshot } = marked();
  const sent: string[] = [];
  const spy = (body: unknown) => (r: Route) => {
    sent.push(`${r.request().method()} ${r.request().postData() ?? ""}`.trim());
    return r.fulfill({ json: body });
  };
  await openLive(page, route, {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    [`PATCH /api/accounts/${encodeURIComponent(gone.id)}`]: spy({ changeId: "c1" }),
    "POST /api/changes/c1/undo": spy({}),
  });
  return { gone, sent };
};

const PLACES = [
  { name: "Wealth", route: "/wealth", row: "main tbody tr", expand: null },
  { name: "Connections", route: "/settings/connections", row: ".px-ar", expand: "Example Bank" },
];

export const defineBankNotListedTests = () => {
  for (const place of PLACES)
    for (const size of SIZES)
      test(`${place.name} marks the account and closes it with Undo at ${size.width}`, async ({
        page,
      }, info) => {
        await page.setViewportSize(size);
        const { sent } = await open(page, place.route);
        if (place.expand)
          await page.getByRole("button", { name: `Accounts, ${place.expand}` }).click();
        const row = page.locator(place.row, { has: page.getByText("Not listed by bank") });
        await expect(row).toHaveCount(1);
        const button = row.getByRole("button", { name: /^Close account/ });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 1 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
        await page.screenshot({
          path: info.outputPath(`${place.name}-${size.width}.png`),
          scale: "device",
          animations: "disabled",
        });

        await button.focus();
        await page.keyboard.press("Enter");
        await expect(row).toHaveCount(0);
        await page.getByRole("button", { name: "Undo" }).click();
        await expect(row).toHaveCount(1);
        await expect.poll(() => sent).toEqual(['PATCH {"closed":true}', "POST {}"]);
      });
};
