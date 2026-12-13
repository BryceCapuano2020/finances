import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { call } from "./call.ts";
import { goldenUrl, inputs, PINNED_NOW, readGolden } from "./golden-cases.ts";
import { methods } from "./methods.ts";

const update = process.env.UPDATE_GOLDEN === "1";
const root = fileURLToPath(new URL("../../..", import.meta.url));

beforeAll(() => vi.useFakeTimers({ now: new Date(PINNED_NOW) }));

afterAll(() => {
  vi.useRealTimers();
  if (update) {
    const files = Object.keys(inputs).map((m) => fileURLToPath(goldenUrl(m)));
    execFileSync("npx", ["biome", "format", "--write", ...files], { cwd: root });
  }
});

describe("goldens", () => {
  test("cover every method and nothing else", () => {
    const names = Object.keys(methods).sort();
    expect(Object.keys(inputs).sort()).toEqual(names);
    if (!update) {
      const files = readdirSync(new URL("../golden", import.meta.url)).sort();
      expect(files).toEqual(names.map((n) => `${n}.json`));
    }
  });

  test.each(Object.entries(inputs))("%s matches its golden", (method, input) => {
    const actual = { input: input(), output: JSON.parse(call(method, JSON.stringify(input()))) };
    expect(actual.output).not.toHaveProperty("error");
    if (update) writeFileSync(goldenUrl(method), JSON.stringify(actual, null, 2));
    expect(readGolden(method)).toEqual(JSON.parse(JSON.stringify(actual)));
  });
});
