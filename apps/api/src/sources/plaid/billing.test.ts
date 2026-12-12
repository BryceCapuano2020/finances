import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const sources = readdirSync(import.meta.dirname)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => [f, readFileSync(join(import.meta.dirname, f), "utf8")] as const);

it.each([
  "/accounts/balance/get",
  "/transactions/refresh",
  "/investments/refresh",
  "/transactions/recurring/get",
  "required_if_supported_products",
  "optional_products",
])("no Plaid source file uses %s", (needle) => {
  expect(sources.filter(([, text]) => text.includes(needle)).map(([name]) => name)).toEqual([]);
});
