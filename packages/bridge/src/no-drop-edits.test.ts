import { globSync, readFileSync } from "node:fs";
import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { expect, test } from "vitest";
import * as session from "./session.ts";

const shipped = ["packages/bridge/src", "packages/views/src", "apps/ios"].flatMap((dir) =>
  globSync(`${dir}/**/*.{ts,swift}`, { cwd: new URL("../../..", import.meta.url).pathname }).filter(
    (path) => !/(\.test\.ts|Tests\/|\.build\/)/.test(path),
  ),
);

test("no undo request can carry drop_edits, since nothing shipped names it", () => {
  expect(shipped.length).toBeGreaterThan(100);
  const naming = shipped.filter((path) =>
    /drop_?edits/i.test(readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8")),
  );
  expect(naming).toEqual([]);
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
