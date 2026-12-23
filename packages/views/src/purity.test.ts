import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" }).filter(
  (file) => file.endsWith(".ts") && !file.endsWith(".test.ts"),
);
const read = (file: string) => readFileSync(`${import.meta.dirname}/${file}`, "utf8");

const BANNED =
  /\b(window|document|localStorage|sessionStorage|navigator)\s*\.|\bfetch\s*\(|new Date\(\s*\)|Date\.now\b|todayIso/;

describe("views stay pure", () => {
  it("reads no browser global, network or clock", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => BANNED.test(read(file)))).toEqual([]);
  });

  it("imports only core and its own files", () => {
    const outside = files.flatMap((file) =>
      [...read(file).matchAll(/from "([^"]+)"/g)]
        .map((m) => m[1] ?? "")
        .filter((from) => from !== "@finances/core" && !from.startsWith("."))
        .map((from) => `${file}: ${from}`),
    );
    expect(outside).toEqual([]);
  });
});
