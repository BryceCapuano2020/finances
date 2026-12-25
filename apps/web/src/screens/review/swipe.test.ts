import { describe, expect, it } from "vitest";
import { confirms, intent, startsSwipe } from "./swipe.ts";

describe("swipe", () => {
  it("starts for touch and pen, away from the back gesture edge", () => {
    expect(startsSwipe("touch", 20)).toBe(true);
    expect(startsSwipe("pen", 200)).toBe(true);
    expect(startsSwipe("touch", 19)).toBe(false);
    expect(startsSwipe("mouse", 200)).toBe(false);
  });

  it("waits out a tap, then takes only a drag that is more right than up or down", () => {
    expect(intent(5, 5)).toBe("wait");
    expect(intent(12, 4)).toBe("swipe");
    expect(intent(12, -12)).toBe("leave");
    expect(intent(3, 30)).toBe("leave");
    expect(intent(-30, 0)).toBe("leave");
  });

  it("confirms from a third of the width", () => {
    expect(confirms(100, 300)).toBe(true);
    expect(confirms(99, 300)).toBe(false);
  });
});
