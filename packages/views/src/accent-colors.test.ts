import { PREFERENCES } from "@finances/core";
import { describe, expect, it } from "vitest";
import { accent, accentPair } from "./accent-colors.ts";

const luminance = (hex: string) =>
  [1, 3, 5]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);

const contrast = (a: string, b: string) => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

const APP_LIGHT = ["#ffffff", "#f2f2f7"];
const APP_DARK = ["#000000", "#1c1c1e", "#2c2c2e"];

describe("accent colors on the iPhone", () => {
  it.each(PREFERENCES.accent.values)("keeps %s text readable, light and dark", (name) => {
    const { light, dark } = accentPair(name);
    for (const ground of APP_LIGHT) expect(contrast(light, ground)).toBeGreaterThanOrEqual(4.5);
    for (const ground of APP_DARK) expect(contrast(dark, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it("follows the stored choice and falls back to gold", () => {
    const shown = (preferences: object) =>
      accent({ snapshot: { preferences }, today: "2030-01-15" } as never);
    expect(shown({ accent: "blue" })).toEqual(accentPair("blue"));
    expect(shown({ accent: "green" })).toEqual(accentPair("gold"));
  });
});
