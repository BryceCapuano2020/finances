import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test } from "vitest";
import { OUTPUT } from "../build.ts";
import { inputs, PINNED_NOW, readGolden } from "./golden-cases.ts";

const JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";

const pinClock = `const RealDate = Date;
Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [${Date.parse(PINNED_NOW)}])); }
};`;

describe.skipIf(!existsSync(JSC))("JavaScriptCore", () => {
  const dir = mkdtempSync(join(tmpdir(), "bridge-jsc-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test.each(Object.keys(inputs))("runs %s and matches its golden", (method) => {
    const { input, output } = readGolden(method);
    const script = join(dir, `${method}.js`);
    writeFileSync(
      script,
      `${pinClock}
load(${JSON.stringify(fileURLToPath(OUTPUT))});
print(encodeURIComponent(Finances.call(${JSON.stringify(method)}, ${JSON.stringify(JSON.stringify(input))})));`,
    );
    const printed = execFileSync(JSC, [script], { encoding: "utf8", maxBuffer: 16_000_000 });
    expect(JSON.parse(decodeURIComponent(printed.trim()))).toEqual(output);
  });
});
