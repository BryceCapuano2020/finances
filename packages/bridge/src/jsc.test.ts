import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { bundle } from "../build.ts";
import { call } from "./call.ts";
import { inputs, PINNED_NOW, viewInputs } from "./golden-cases.ts";
import { screenCases } from "./screen-cases.ts";
import * as session from "./session.ts";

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

  const run = (id: string, body: string): unknown => {
    const script = join(dir, `${id.replace("/", "-")}.js`);
    writeFileSync(script, `${pinClock}\nload(${JSON.stringify(shared)});\n${body}`);
    const printed = execFileSync(JSC, [script], { encoding: "utf8", maxBuffer: 16_000_000 });
    return JSON.parse(decodeURIComponent(printed.trim()));
  };
  const print = (expression: string) => `print(encodeURIComponent(${expression}));`;
  const quoted = (...values: string[]) => values.map((v) => JSON.stringify(v)).join(", ");

  test.each(calls)("runs $id like Node does", ({ id, name, args }) => {
    const input = JSON.stringify(args);
    const printed = run(id, print(`Finances.call(${quoted(name, input)})`));
    expect(printed).toEqual(JSON.parse(call(name, input)));
  });

  test.each(Object.entries(viewInputs()))("answers the %s view like Node does", (name, params) => {
    const text = JSON.stringify(demoSnapshot());
    const input = JSON.stringify(params);
    const printed = run(
      `view-${name}`,
      `Finances.open(${quoted(text, DEMO_TODAY)});\n${print(`Finances.view(${quoted(name, input)})`)}`,
    );
    session.open(text, DEMO_TODAY);
    expect(printed).toEqual(JSON.parse(session.view(name, input)));
  });
});
