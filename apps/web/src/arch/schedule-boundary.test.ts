import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repo = resolve(import.meta.dirname, "../../../..");
const here = join(repo, "packages/core/src/schedule");

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return item.name === "node_modules" ? [] : sources(path);
    return /\.tsx?$/.test(item.name) ? [path] : [];
  });

const importsOf = (file: string): string[] =>
  [...readFileSync(file, "utf8").matchAll(/(?:from|import\()\s*["'](\.[^"']*)["']/g)].map(
    ([, path]) => relative(here, resolve(dirname(file), path ?? "")),
  );

const isInside = (path: string) => !path.startsWith("..");

describe("schedule boundary", () => {
  it("is imported from outside only through index.ts", () => {
    const outside = ["apps", "packages"]
      .flatMap((top) => sources(join(repo, top)))
      .filter((file) => !isInside(relative(here, file)));
    const deep = outside.flatMap(importsOf).filter((path) => isInside(path) && path !== "index.ts");
    expect(deep).toEqual([]);
  });

  it("imports nothing from budget, flows, insights or views", () => {
    const reached = sources(here)
      .flatMap(importsOf)
      .filter((path) => /^\.\.\/(budget|flows|insights|views)(\/|$)/.test(path));
    expect(reached).toEqual([]);
  });
});
