import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");

it("sums and differences come from core, not from the tools", () => {
  expect(read("spending.ts")).not.toMatch(/\.reduce\(/);
  expect(read("overview.ts")).not.toMatch(/spentCents\s*-/);
});
