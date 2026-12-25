import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { appQueryKeys } from "@finances/views/saved-filters";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { call } from "./call.ts";
import { inputs, PINNED_NOW, viewInputs } from "./golden-cases.ts";
import type { Input } from "./input.ts";
import { methods } from "./methods.ts";
import { screenCases } from "./screen-cases.ts";
import * as session from "./session.ts";
import { views } from "./views/index.ts";

const update = process.env.UPDATE_GOLDEN === "1";
const dir = new URL("../golden/", import.meta.url);

const save = (id: string, golden: object) => {
  const file = new URL(`${id}.json`, dir);
  mkdirSync(new URL(".", file), { recursive: true });
  writeFileSync(file, JSON.stringify(golden, null, 2));
};

beforeAll(() => {
  vi.useFakeTimers({ now: new Date(PINNED_NOW) });
  if (!update) return;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
});

afterAll(() => vi.useRealTimers());

describe("goldens", () => {
  test("list the query keys the Swift type has to hold", () => {
    expect(appQueryKeys).toContain("categoryIds");
    if (update) save("query-keys", appQueryKeys);
  });

  test("cover every method and nothing else", () => {
    expect(Object.keys(inputs).sort()).toEqual(Object.keys(methods).sort());
    expect(Object.keys(viewInputs()).sort()).toEqual(Object.keys(views).sort());
  });

  test.each(Object.entries(viewInputs()))("view %s round-trips without error", (name, params) => {
    const demo = JSON.parse(call("demo", "{}"));
    session.open(demo.text, demo.today);
    const output = JSON.parse(session.view(name, JSON.stringify(params)));
    expect(output).not.toHaveProperty("error");
    if (update) save(`view/${name}`, { params, output });
  });

  test.each(Object.entries(inputs))("%s round-trips without error", (method, build) => {
    const input = build() as Input;
    const output = JSON.parse(call(method, JSON.stringify(input)));
    expect(output).not.toHaveProperty("error");
    expect(output).toEqual(methods[method]?.(input));
    if (update) save(method, { input, output });
  });

  test.each(screenCases)("$id round-trips without error", ({ id, name, args }) => {
    const output = JSON.parse(call(name, JSON.stringify(args)));
    expect(output?.error).toBeUndefined();
    if (update) save(id, { name, args, output });
  });
});
