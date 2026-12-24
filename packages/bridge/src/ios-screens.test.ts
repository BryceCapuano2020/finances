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
