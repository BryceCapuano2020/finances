import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const screens = new URL("../../../apps/ios/Finances/Screens/", import.meta.url);

test.each([
  "Transactions/TransactionDetailScreen.swift",
  "CashFlow/CashFlowPanelSheet.swift",
  "Rules/RulesScreen.swift",
])("%s offers Undo on the sheet that can edit a transaction", (path) => {
  expect(readFileSync(new URL(path, screens), "utf8")).toContain("UndoToast(lift: 12)");
});
