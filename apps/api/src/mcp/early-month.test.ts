import {
  addMonths,
  breakdownView,
  categoryTopMerchants,
  historyStart,
  longerStart,
  merchantsLackRows,
  monthEnd,
  usualLacksRows,
} from "@finances/core";
import { expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { getSpending } from "./tools/read/spending.ts";

const MONTH = "2029-04";

const older = Array.from({ length: 24 }, (_, i) => addMonths("2027-02", i)).map((month, i) =>
  makeTransaction({
    id: `old-${month}`,
    date: `${month}-07`,
    categoryId: "c1",
    merchant: `Stall ${i % 3}`,
    amountCents: -(1_000 + i * 311),
  }),
);

it("gives an early loaded month the Breakdown and top merchants its screens give", async () => {
  const w = await screenWorld(older);
  const app = await w.screen();
  expect(historyStart(TODAY) <= `${MONTH}-01`).toBe(true);
  expect(usualLacksRows(app, { kind: "month", start: `${MONTH}-01`, end: monthEnd(MONTH) })).toBe(
    true,
  );
  expect(merchantsLackRows(app, MONTH)).toBe(true);
  const out = await w.read(getSpending, { month: MONTH, category: "c1" });

  const shown = breakdownView(app, `${MONTH}-01`, monthEnd(MONTH), { whole: false });
  expect(out.breakdown.total_cents).toBe(shown.totalCents);
  expect(out.breakdown.slices.map((s: { spent_cents: number }) => s.spent_cents)).toEqual(
    shown.slices.map((s) => s.cents),
  );

  const longer = await w.screen(longerStart(TODAY));
  const top = categoryTopMerchants(longer, "c1", MONTH);
  expect(top.year).not.toEqual(categoryTopMerchants(app, "c1", MONTH).year);
  expect(out.category_page.top_merchants_year).toEqual(
    top.year.map((m) => ({ merchant: m.id, name: m.name, spent_cents: m.cents })),
  );
});
