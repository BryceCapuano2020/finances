import { describe, expect, it } from "vitest";
import { fitStep, isCut } from "./fitText.ts";

describe("fitStep", () => {
  it("keeps the base size when the text fits", () => {
    expect(fitStep(180, 200, 0)).toBe(0);
  });

  it("takes the first step that fits", () => {
    expect(fitStep(210, 200, 0)).toBe(1);
    expect(fitStep(240, 200, 0)).toBe(2);
    expect(fitStep(260, 200, 0)).toBe(3);
  });

  it("stops at the floor when nothing fits", () => {
    expect(fitStep(400, 200, 0)).toBe(3);
  });

  it("works back to the natural width from a shrunk step", () => {
    expect(fitStep(189, 200, 1)).toBe(1);
    expect(fitStep(160, 200, 2)).toBe(0);
  });
});

describe("isCut", () => {
  it("is true only when text is wider than the box", () => {
    expect(isCut(201, 200)).toBe(true);
    expect(isCut(200, 200)).toBe(false);
  });
});
