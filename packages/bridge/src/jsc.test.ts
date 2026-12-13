import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { bundle } from "../build.ts";
import { call } from "./call.ts";
import { inputs, PINNED_NOW } from "./golden-cases.ts";
import { screenCases } from "./screen-cases.ts";

const JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";

const pinClock = `const RealDate = Date;
Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [${Date.parse(PINNED_NOW)}])); }
};`;

describe.skipIf(!existsSync(JSC))("JavaScriptCore", () => {
  const dir = mkdtempSync(join(tmpdir(), "bridge-jsc-"));
  const shared = join(dir, "shared.js");

  beforeAll(async () => {
    vi.useFakeTimers({ now: new Date(PINNED_NOW), toFake: ["Date"] });
    writeFileSync(shared, await bundle());
  });

  afterAll(() => {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  const calls = [
    ...Object.entries(inputs).map(([name, build]) => ({ id: name, name, args: build() })),
    ...screenCases,
  ];

  test.each(calls)("runs $id like Node does", ({ id, name, args }) => {
    const input = JSON.stringify(args);
    const script = join(dir, `${id.replace("/", "-")}.js`);
    writeFileSync(
      script,
      `${pinClock}
load(${JSON.stringify(shared)});
print(encodeURIComponent(Finances.call(${JSON.stringify(name)}, ${JSON.stringify(input)})));`,
    );
    const printed = execFileSync(JSC, [script], { encoding: "utf8", maxBuffer: 16_000_000 });
    expect(JSON.parse(decodeURIComponent(printed.trim()))).toEqual(JSON.parse(call(name, input)));
  });
});
