import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const root = new URL("../../..", import.meta.url).pathname;
const source = (path: string) => readFileSync(`${root}${path}`, "utf8");
const screens = globSync("apps/ios/Finances/Screens/**/*.swift", { cwd: root });

test("a merge keeps the pairs left unchecked, as web does", () => {
  const screen = source("apps/ios/Finances/Screens/Connections/DuplicatesScreen.swift");
  expect(screen).not.toMatch(/choices = \[:\]\n/);
});

test("undo blockers that read the same stay apart", () => {
  const row = source("apps/ios/Finances/Screens/Activity/RunQuestionRow.swift");
  expect(row).not.toMatch(/question\.blockers, id: \\\.text/);
});

test("every amount field drops stale commas as it is edited", () => {
  const counts = screens
    .map((path) => ({ path, text: source(path) }))
    .map(({ path, text }) => ({
      path,
      fields: text.match(/keyboardType\(\.decimalPad\)/g)?.length ?? 0,
      ungrouped: text.match(/\.ungrouping\(/g)?.length ?? 0,
    }));
  expect(counts.filter((c) => c.fields !== c.ungrouped)).toEqual([]);
  expect(counts.filter((c) => c.fields > 0).length).toBeGreaterThan(4);
});

test("the category page shows the average only on its chart line", () => {
  const screen = source("apps/ios/Finances/Screens/Category/CategoryScreen.swift");
  expect(screen).not.toContain("view.average");
  expect(screen).toContain("namesLine: true");
});

test("the transaction page names the merchant once", () => {
  const screen = source("apps/ios/Finances/Screens/Transactions/TransactionDetailScreen.swift");
  expect(screen).not.toMatch(/navigationTitle\(view\?\.title|"Merchant page"|"Category page"/);
  expect(screen).not.toContain('LabeledField("Merchant")');
});

test("the merchant page does not repeat its name on each visit", () => {
  const screen = source("apps/ios/Finances/Screens/Merchant/MerchantScreen.swift");
  expect(screen).toContain("pageName: view?.name");
});

test("the transaction page links push onto the stack the tabs keep", () => {
  const screen = source("apps/ios/Finances/Screens/Transactions/TransactionDetailScreen.swift");
  expect(screen).not.toContain("navigationDestination(item:");
  expect(screen).toContain("PageStack {");
});

test("every stack is a page stack, which sets destinations and push together", () => {
  const container = "apps/ios/Finances/App/Destination.swift";
  const rest = globSync("apps/ios/Finances/**/*.swift", { cwd: root }).filter(
    (p) => p !== container,
  );
  const own = /NavigationStack|destinations\(\)|navigationDestination\(for:/;
  expect(rest.filter((p) => own.test(source(p)))).toEqual([]);
  expect(source(container)).toContain("root.destinations()");
  expect(source(container)).toContain(".environment(\\.push)");
});
