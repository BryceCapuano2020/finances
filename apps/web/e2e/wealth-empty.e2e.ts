import { demoSnapshot } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

test("an empty Wealth screen shows one $0 label and no change", async ({ page }) => {
  const snapshot = { ...demoSnapshot(), accounts: [], transactions: [], paybackLinks: [] };
  await openLive(
    page,
    "/wealth",
    {
      "GET /api/snapshot": respond(200, snapshot),
      "GET /api/transactions": respond(200, []),
      "GET /api/net-worth": respond(200, []),
    },
    "shifted",
  );
  const card = page.getByRole("region", { name: "Net worth" });
  await expect(card.getByText("No data yet.")).toBeVisible();
  await expect(card.getByText(/^\$0$/)).toHaveCount(1);
  await expect(card.getByText("since")).toHaveCount(0);
  await expect(card.getByRole("img", { name: /^(Up|Down) / })).toHaveCount(0);
});
