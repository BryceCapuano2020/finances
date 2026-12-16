import { describe, expect, it } from "vitest";
import { panelScrollBy } from "./panelScroll.ts";

describe("panelScrollBy", () => {
  it("does not scroll when the panel is fully visible", () => {
    expect(panelScrollBy({ top: 100, bottom: 500 }, 800)).toBe(0);
  });

  it("scrolls the least amount that shows the bottom", () => {
    expect(panelScrollBy({ top: 600, bottom: 1000 }, 800)).toBe(200);
  });

  it("scrolls back up when the top is above the screen", () => {
    expect(panelScrollBy({ top: -40, bottom: 360 }, 800)).toBe(-40);
  });

  it("aligns the top with the screen when the panel is taller than the room", () => {
    expect(panelScrollBy({ top: 300, bottom: 1300 }, 800)).toBe(300);
  });
});
