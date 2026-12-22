import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("monarch oauth reads its rows through the shared oauth store", () => {
  const src = readFileSync("src/sources/monarch/oauth.ts", "utf8");
  expect(src).toContain("db/oauth-store");
  expect(src).not.toMatch(/FROM oauth_tokens/);
});
