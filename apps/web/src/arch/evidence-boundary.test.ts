import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { expect, it } from "vitest";

const repo = resolve(import.meta.dirname, "../../../..");

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return item.name === "node_modules" ? [] : sources(path);
    return /\.tsx?$/.test(item.name) && !item.name.includes(".test.") ? [path] : [];
  });

it("reads the rows held only to judge in the never posted rule and nowhere that shows or counts", () => {
  const readers = ["packages/core/src", "apps/web/src", "apps/api/src"]
    .flatMap((dir) => sources(join(repo, dir)))
    .filter((file) => /\.evidence\b|\bevidence\s*[?:}]/.test(readFileSync(file, "utf8")))
    .map((file) => relative(repo, file))
    .sort();
  expect(readers).toEqual([
    "packages/core/src/agent/scope.ts",
    "packages/core/src/budget/older.ts",
    "packages/core/src/domain.ts",
    "packages/core/src/flows/deletion.ts",
    "packages/core/src/flows/evidence.ts",
    "packages/core/src/flows/memo.ts",
    "packages/core/src/flows/never-posted.ts",
  ]);
});
