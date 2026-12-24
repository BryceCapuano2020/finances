import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");
const PLAIN =
  /\.show\(\s*[`"][^`"]*(could not|can't|failed|refused|not found|changed since|not updated|no longer|not saved|not deleted|not linked|timed out)/i;

describe("refusal toasts", () => {
  it("are never raised as plain messages", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
      (file) => /\.tsx?$/.test(file) && !file.includes(".test."),
    );
    expect(files.filter((file) => PLAIN.test(readFileSync(join(SRC, file), "utf8")))).toEqual([]);
  });
});
