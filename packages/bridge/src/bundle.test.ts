import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bundle, OUTPUT } from "../build.ts";

test("the committed bundle matches a fresh build", async () => {
  const fresh = await bundle();
  expect(
    readFileSync(OUTPUT, "utf8") === fresh,
    "stale: run npm run build:bridge -w @finances/bridge",
  ).toBe(true);
});
