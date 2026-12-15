import { describe, expect, it } from "vitest";
import { logoFor } from "./institutionLogos.ts";

const logos = { "Example Bank": "bank.png", "Card Co": "card.png" };

describe("logoFor", () => {
  it("matches the exact name", () => {
    expect(logoFor(logos, "Example Bank")).toBe("bank.png");
  });
  it("ignores case and spacing", () => {
    expect(logoFor(logos, " example bank ")).toBe("bank.png");
  });
  it("matches a longer or shorter variant of the same institution", () => {
    expect(logoFor(logos, "Card Co Credit Card")).toBe("card.png");
    expect(logoFor({ "Example Bank NA": "na.png" }, "Example Bank")).toBe("na.png");
  });
  it("does not match a different institution that shares letters", () => {
    expect(logoFor(logos, "Card Company")).toBeUndefined();
    expect(logoFor(logos, "Other")).toBeUndefined();
  });
});
