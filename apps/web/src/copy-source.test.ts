import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );

const insights = join(__dirname, "../../../packages/core/src/insights");
const web = join(__dirname, "screens");

const sources = [
  ...walk(insights).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")),
  ...walk(web).filter((f) => f.endsWith(".tsx")),
];

// Copy rule: no "your". Rendered text is covered by e2e/copy.e2e.ts; this covers
// strings that only render on error or on a data condition.
it("keeps 'your' out of toast and insight copy", () => {
  const hits: string[] = [];
  for (const file of sources) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(
      /(?:toast\.show\(\s*|detail:\s*|title:\s*)(["`])((?:\\.|(?!\1).)*)\1/gs,
    )) {
      if (/\byour\b/i.test(m[2] ?? "")) hits.push(`${file}: ${m[2]}`);
    }
  }
  expect(hits).toEqual([]);
});
