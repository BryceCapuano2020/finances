import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" });
const sheetsIn = (file: string) =>
  [...readFileSync(join(SRC, file), "utf8").matchAll(/["'](\.[^"']+\.css)(?:\?\w+)?["']/g)].map(
    (m) => join(dirname(file), m[1] ?? ""),
  );

describe("room styles", () => {
  it("loads every room's style sheet with the first page, never after it", () => {
    const first = new Set([...sheetsIn("roomStyles.ts"), ...sheetsIn("main.tsx")]);
    const rooms = files
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .flatMap(sheetsIn);
    expect(rooms.length).toBeGreaterThan(5);
    expect(rooms.filter((sheet) => !first.has(sheet))).toEqual([]);
  });
});
