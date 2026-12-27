import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PREFERENCES } from "@finances/core";
import { ACCENTS } from "@finances/views/accent-colors";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
const token = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{3,6});`))?.[1] ?? "";
const full = (hex: string) =>
  hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
const light = (hex: string) =>
  [0, 2, 4]
    .map((i) => Number.parseInt(full(hex).slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
const tinted = (fill: string, ground: string, share: number) =>
  `#${[0, 2, 4]
    .map((i) =>
      Math.round(
        Number.parseInt(full(fill).slice(i, i + 2), 16) * share +
          Number.parseInt(full(ground).slice(i, i + 2), 16) * (1 - share),
      )
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const contrast = (a: string, b: string) => {
  const [low = 0, high = 0] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

describe("accent presets", () => {
  it("offers every preference value, with gold as the stylesheet has it", () => {
    expect(Object.keys(ACCENTS)).toEqual(PREFERENCES.accent.values);
    expect(ACCENTS.gold).toEqual(
      ["accent", "accent-ink", "accent-text", "on-accent", "accent-line", "accent-soft"].map(token),
    );
  });

  it("hovers a primary button in the chosen accent", () => {
    expect(css).toMatch(/\.btn\.primary:hover \{\s*background: var\(--accent-hover, #b5861a\);/);
  });

  it.each(Object.entries(ACCENTS))("keeps %s readable", (_, colors) => {
    const [fill = "", ink = "", text = "", on = "", line = "", soft = ""] = colors;
    for (const ground of [token("bg"), token("surface"), token("surface-2"), soft])
      expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink, soft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(on, fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(on, tinted(fill, token("surface"), 0.78))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(line, token("surface"))).toBeGreaterThanOrEqual(3);
  });
});
