import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const OFX = `<OFX><BANKTRANLIST><DTSTART>20300101<DTEND>20300131
<STMTTRN><DTPOSTED>20300105<TRNAMT>-20.00<NAME>Cafe Downtown</STMTTRN>
<STMTTRN><DTPOSTED>20300120<TRNAMT>-30.00<NAME>Book Shop</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>50.00<DTASOF>20300131</LEDGERBAL></OFX>`;

const snapshot = () => {
  const s = demoSnapshot();
  const base = s.accounts[0];
  if (!base) throw new Error("no demo account");
  return {
    ...s,
    accounts: [
      ...s.accounts,
      { ...base, id: "manual:ira", source: "manual", name: "Example IRA", type: "investment" },
    ],
  };
};

const open = async (page: Page, calls: string[], overrides = {}) => {
  await openLive(page, "/settings/connections", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot()) }),
    "POST /api/statements/import": (r) => {
      calls.push(r.request().url());
      return respond(200, {
        added: 2,
        skipped: 0,
        changeId: r.request().url().includes("dryRun") ? null : "chg1",
      })(r);
    },
    "POST /api/changes/chg1/undo": (r) => {
      calls.push("undo");
      return respond(200)(r);
    },
    ...overrides,
  });
};

const pickAccount = async (page: Page) => {
  await page
    .getByRole("region", { name: "Import statement" })
    .getByRole("button", { name: /Account/ })
    .click();
  await page.getByRole("button", { name: /^Example IRA/ }).click();
};

const upload = (page: Page, text: string) =>
  page
    .getByLabel("Statement file")
    .setInputFiles({ name: "jan.ofx", mimeType: "text/plain", buffer: Buffer.from(text) });

test("imports a statement file with a preview, a tie out and Undo", async ({ page }) => {
  const calls: string[] = [];
  await open(page, calls);
  await pickAccount(page);
  await upload(page, OFX);
  const card = page.getByRole("region", { name: "Import statement" });
  await expect(card.getByText("Rows found").locator("xpath=..")).toContainText("2");
  await expect(card.getByText("From").locator("xpath=..")).toContainText("Jan 1, 2030");
  await expect(card.getByLabel("Closing balance")).toHaveValue("$50");
  await expect(card.getByLabel("Opening balance")).toHaveValue("$100");
  await expect(card.getByRole("img", { name: "Ties out" })).toBeVisible();
  await expect(card.getByText("New rows").locator("xpath=..")).toContainText("2");

  await card.getByLabel("Closing balance").fill("40");
  await expect(card.getByRole("img", { name: "Does not tie out" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Import" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await card.getByLabel("Closing balance").fill("50");

  await card.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("Added 2 rows")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => calls.includes("undo")).toBe(true);
  const writes = calls.filter((c) => c.includes("statements"));
  expect(writes.slice(0, -1).every((c) => c.includes("dryRun"))).toBe(true);
  expect(writes.at(-1)).not.toContain("dryRun");
});

test("a file it cannot read shows the reason", async ({ page }) => {
  await open(page, []);
  await upload(page, "hello");
  await expect(page.getByText("Needs Date, Description and Amount columns")).toBeVisible();
});

test("the import card fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, []);
  await pickAccount(page);
  await upload(page, OFX);
  const card = page.getByRole("region", { name: "Import statement" });
  await expect(card.getByRole("button", { name: "Import" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
