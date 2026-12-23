import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { expect, it } from "vitest";

it("monarch oauth reads its rows through the shared oauth store", () => {
  const src = readFileSync("src/sources/monarch/oauth.ts", "utf8");
  expect(src).toContain("db/oauth-store");
  expect(src).not.toMatch(/FROM oauth_tokens/);
});

const typescript = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .map((file) => join(dir, file));

// A commented-out import is not a user.
const code = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/^\s*\/\*[\s\S]*?\*\//gm, "")
    .replace(/^\s*\/\/.*$/gm, "");

const imports = (file: string) =>
  [...code(file).matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)/g)].map((m) =>
    join(dirname(file), m[1] ?? ""),
  );

it("every source file is imported by one that is not a test", () => {
  const sources = typescript("src");
  const imported = new Set([...sources, ...typescript("scripts")].flatMap(imports));
  const unused = sources
    .filter((file) => !imported.has(file) && file !== "src/index.ts")
    .map((file) => relative("src", file));
  expect(unused).toEqual([]);
});
