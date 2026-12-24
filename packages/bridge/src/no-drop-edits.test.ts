import { globSync, readFileSync } from "node:fs";
import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { expect, test } from "vitest";
import * as session from "./session.ts";

const shipped = ["packages/bridge/src", "packages/views/src", "apps/ios"].flatMap((dir) =>
  globSync(`${dir}/**/*.{ts,swift}`, { cwd: new URL("../../..", import.meta.url).pathname }).filter(
    (path) => !/(\.test\.ts|Tests\/|\.build\/)/.test(path),
  ),
);

const source = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

const naming = (pattern: RegExp) => shipped.filter((path) => pattern.test(source(path)));

test("only the reply to a refused run undo can name dropEdits, and it names it once", () => {
  expect(shipped.length).toBeGreaterThan(100);
  expect(naming(/drop_?edits/i)).toEqual(["packages/bridge/src/views/run-undo.ts"]);
  expect(source("packages/bridge/src/views/run-undo.ts").match(/drop_?edits/gi)).toHaveLength(1);
});

test("only the Confirm undo tap sends the request that drops edits", () => {
  expect(naming(/\.confirmRunUndo\(/)).toEqual([
    "apps/ios/Finances/Screens/Activity/ActivityModel.swift",
  ]);
  expect(naming(/model\.confirm\(/)).toEqual([
    "apps/ios/Finances/Screens/Activity/ActivityScreen.swift",
  ]);
  expect(naming(/view\.confirm\b/)).toEqual([
    "apps/ios/FinancesKit/Sources/FinancesKit/App/RunAsk.swift",
  ]);
});

const undos = (value: unknown): { path: string; body: string | null }[] => {
  if (!value || typeof value !== "object") return [];
  const own = "undo" in value && value.undo ? [value.undo as never] : [];
  return [...own, ...Object.values(value).flatMap(undos)];
};

test("the undo of a bank sync is sent with no body", () => {
  session.close();
  session.open(JSON.stringify(demoSnapshot()), DEMO_TODAY);
  const shown = JSON.parse(session.view("activity", JSON.stringify({ demo: true })));
  const runs = undos(shown).filter((u) => u.path.startsWith("api/plaid/runs/"));
  expect(runs.length).toBeGreaterThan(0);
  expect(runs.filter((u) => u.body !== null)).toEqual([]);
});
