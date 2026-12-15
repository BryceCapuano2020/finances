import { describe, expect, it } from "vitest";
import {
  describePreferences,
  displayPagePreferences,
  PREFERENCES,
  type PreferenceSpec,
  parsePreferencePatch,
  preferenceError,
  withDefaults,
} from "./registry.ts";

describe("registry", () => {
  it("registers showCents off by default", () => {
    expect(PREFERENCES.showCents).toMatchObject({ type: "boolean", default: false });
  });

  it("gives every entry a label, a description and a valid default", () => {
    for (const [key, spec] of Object.entries(PREFERENCES)) {
      expect(spec.label.length, key).toBeGreaterThan(0);
      expect(spec.description.length, key).toBeGreaterThan(0);
      expect(preferenceError(spec as PreferenceSpec, spec.default), key).toBeNull();
    }
  });
});

describe("a retired spendingChart value", () => {
  it("falls back to the default", () => {
    expect(withDefaults({ spendingChart: "band" }).spendingChart).toBe("flexible");
    expect(withDefaults({ spendingChart: "difference" }).spendingChart).toBe("difference");
  });
});

describe("displayPagePreferences", () => {
  it("puts Show cents first and leaves choices that live on their own screens out", () => {
    expect(displayPagePreferences()).toEqual(["showCents"]);
  });
});

describe("preferenceError", () => {
  const bounded: PreferenceSpec = {
    type: "number",
    min: 1,
    max: 12,
    default: 6,
    label: "Months",
    description: "How many months.",
  };
  const choice: PreferenceSpec = {
    type: "enum",
    values: ["a", "b"],
    default: "a",
    label: "Choice",
    description: "A or B.",
  };

  it.each([
    [bounded, 1, null],
    [bounded, 12, null],
    [bounded, 0, "must be between 1 and 12"],
    [bounded, 13, "must be between 1 and 12"],
    [bounded, Number.NaN, "must be a number"],
    [bounded, "6", "must be a number"],
    [choice, "b", null],
    [choice, "c", "must be one of a, b"],
    [PREFERENCES.showCents as PreferenceSpec, true, null],
    [PREFERENCES.showCents as PreferenceSpec, "true", "must be true or false"],
  ])("checks %j against %j", (spec, value, error) => {
    expect(preferenceError(spec, value)).toBe(error);
  });
});

describe("parsePreferencePatch", () => {
  it("accepts a partial object of known keys", () => {
    expect(parsePreferencePatch({ showCents: true })).toEqual({
      ok: true,
      patch: { showCents: true },
    });
  });

  it.each([
    [null, "body must be an object"],
    [[], "body must be an object"],
    [{}, "body needs at least one preference"],
    [{ nope: 1 }, "nope is not a preference"],
    [{ showCents: "yes" }, "showCents must be true or false"],
    [{ compareTo: "yesterday" }, "compareTo must be one of usual, previous, lastYear"],
  ])("rejects %j", (body, error) => {
    expect(parsePreferencePatch(body)).toEqual({ ok: false, error });
  });
});

describe("withDefaults", () => {
  it("fills missing keys and drops unknown or invalid stored values", () => {
    const merged = withDefaults({ showCents: true, compareTo: "nonsense", gone: 1 });
    expect(merged.showCents).toBe(true);
    expect(merged.compareTo).toBe(PREFERENCES.compareTo.default);
    expect(merged).not.toHaveProperty("gone");
  });
});

describe("describePreferences", () => {
  it("lists every key with value, default and metadata", () => {
    const list = describePreferences(withDefaults({ showCents: true }));
    expect(list.map((p) => p.key)).toEqual(Object.keys(PREFERENCES));
    expect(list.find((p) => p.key === "showCents")).toEqual({
      key: "showCents",
      value: true,
      ...PREFERENCES.showCents,
    });
  });
});
