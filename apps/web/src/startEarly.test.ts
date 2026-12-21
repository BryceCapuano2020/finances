import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("first read", () => {
  it("starts from the first import of main.tsx, ahead of the rest of the app", () => {
    const main = readFileSync(join(import.meta.dirname, "main.tsx"), "utf8");
    expect(main.split("\n")[0]).toBe('import "./startEarly.ts";');
  });
});
