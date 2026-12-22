import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const HOLD = "monarch:hold";

// An imported gas hold on a linked account whose feed has since run well past it.
const withHold = () => {
  const base = demoSnapshot();
  const feed = base.transactions.find((t) => t.amountCents < 0 && !t.pending);
  if (!feed) throw new Error("demo has no posted charge");
  const hold = {
    ...feed,
    id: HOLD,
    date: "2030-12-01",
    amountCents: -10_000,
    merchant: "Harbor Fuel Hold",
    rawDescription: "HARBOR FUEL HOLD",
    pending: true,
    reviewed: true,
  };
  const { splits: _splits, countAsSpending: _count, ...row } = hold;
  const bank = { ...feed, id: "plaid:later", date: "2030-12-09", merchant: "Corner Grocer" };
  const earlier = { ...bank, id: "plaid:earlier", date: "2030-11-20" };
  const snapshot = {
    ...base,
    accounts: base.accounts.map((a) =>
      a.id === feed.accountId ? { ...a, source: "plaid" as const } : a,
    ),
    transactions: [row, bank, earlier, ...base.transactions],
  };
  return snapshot;
};

const open = async (page: Page) => {
  const snapshot = withHold();
  const sent: string[] = [];
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${HOLD}`]: (r: Route) => {
      sent.push(r.request().postData() ?? "");
      return r.fulfill({ json: {} });
    },
  });
  return sent;
};

export const defineNeverPostedTests = () => {
  for (const size of SIZES)
    test(`a charge that never posted is tagged and can be included at ${size.width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(size);
      const sent = await open(page);
      const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
      const tag = row.getByText("Never posted", { exact: true });
      await tag.scrollIntoViewIfNeeded();
      // WebKit reports no intersection inside a content-visibility row, so the box is measured.
      await expect(tag).toBeVisible();
      const box = await tag.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= size.width).toBe(true);
      await expect(row).toHaveAttribute("data-counted", "none");
      await page.screenshot({
        path: info.outputPath(`never-posted-${size.width}.png`),
        scale: "device",
        animations: "disabled",
      });

      await row.locator(".tx-main").click();
      const hidden = page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" });
      await expect(hidden).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator(".drawer").getByText("Never posted", { exact: true }),
      ).toBeVisible();
      await hidden.click();
      await expect(tag).toHaveCount(0);
      await expect(row).not.toHaveAttribute("data-counted", "none");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(tag).toHaveCount(1);
      await expect
        .poll(() => sent)
        .toEqual(['{"countAsSpending":true}', '{"countAsSpending":null}']);
    });
};
