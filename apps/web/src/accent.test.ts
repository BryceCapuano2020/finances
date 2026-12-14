import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(css|tsx)$/.test(entry.name) ? [path] : [];
  });

const DIRECT_ACCENT = /(?<![-\w])(color|stroke)(:\s*|=")var\(--accent\)/;

describe("accent colour", () => {
  it("never sets text or strokes with the fill accent", () => {
    const offenders = files(import.meta.dirname).flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .flatMap((line, i) => (DIRECT_ACCENT.test(line) ? [`${path}:${i + 1}`] : [])),
    );
    expect(offenders).toEqual([]);
  });
});
