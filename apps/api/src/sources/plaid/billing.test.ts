import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const sources = readdirSync(import.meta.dirname)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => [f, readFileSync(join(import.meta.dirname, f), "utf8")] as const);

const standalone = (needle: string) =>
  new RegExp(`(?<![\\w/])${needle.replace(/[/]/g, "\\/")}(?![\\w/])`);

it.each([
  "/accounts/balance/get",
  "/transactions/refresh",
  "/transactions/get",
  "/investments/refresh",
  "/liabilities/get",
  "/transactions/recurring/get",
  "required_if_supported_products",
  "optional_products",
])("no Plaid source file uses %s", (needle) => {
  expect(sources.filter(([, text]) => standalone(needle).test(text)).map(([name]) => name)).toEqual(
    [],
  );
});

it("tells a paid path apart from a free one that ends the same way", () => {
  expect(standalone("/transactions/get").test(`"/investments/transactions/get"`)).toBe(false);
  expect(standalone("/transactions/get").test(`"/transactions/get"`)).toBe(true);
});
