import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = import.meta.dirname;
const BUILT_AT_RUNTIME = ["shade-"];

const files = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, ext);
    return ext.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });

const read = (paths: string[]) => paths.map((p) => readFileSync(p, "utf8")).join("\n");

describe("stylesheets", () => {
  it("style only classes the app uses", () => {
    const css = read(files(SRC, /\.css$/)).replace(/url\([^)]*\)|\d*\.\d+/g, "");
    const code = read([...files(SRC, /\.tsx?$/), join(SRC, "..", "index.html")]);
    const classes = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1] ?? ""));
    const unused = [...classes].filter(
      (c) =>
        !BUILT_AT_RUNTIME.some((prefix) => c.startsWith(prefix)) &&
        !new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(code),
    );
    expect(unused).toEqual([]);
  });
});
