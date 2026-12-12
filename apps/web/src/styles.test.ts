import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("stylesheet rules", () => {
  it("uses Inter only, with no mono or serif font", () => {
    const families = css.match(/font-family:[^;]+;/g) ?? [];
    expect(families.join(" ")).not.toMatch(/mono|serif|newsreader|plex/i);
    expect(css).not.toMatch(/--mono|--serif/);
  });
  it("never uppercases text", () => {
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
  });
});
