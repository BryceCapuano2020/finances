import { describe, expect, it } from "vitest";
import { PREFERENCES, parsePreferencePatch } from "../preferences/registry.ts";
import {
  OBJECTS,
  patchSchema,
  preferencesObject,
  transactionObject,
  validatePatch,
} from "./index.ts";

describe("object definitions", () => {
  it("name every relation after a known object", () => {
    const targets = new Set([...Object.keys(OBJECTS), "tag"]);
    for (const definition of Object.values(OBJECTS))
      for (const p of Object.values(definition.properties))
        if (p.relation) expect(targets).toContain(p.relation);
  });

  it("give enums their values", () => {
    for (const definition of Object.values(OBJECTS))
      for (const p of Object.values(definition.properties))
        if (p.kind === "enum") expect(p.values?.length).toBeGreaterThan(0);
  });
});

describe("validatePatch", () => {
  it("accepts editable fields of the right kind", () => {
    expect(validatePatch(transactionObject, { categoryId: "c1", reviewed: true })).toEqual({
      ok: true,
      value: { categoryId: "c1", reviewed: true },
    });
    expect(validatePatch(transactionObject, { categoryId: null }).ok).toBe(true);
  });

  it("refuses read-only, unknown and mistyped fields", () => {
    expect(validatePatch(transactionObject, { amountCents: 5 })).toEqual({
      ok: false,
      error: "amountCents is not an editable field",
    });
    expect(validatePatch(transactionObject, { nope: 1 }).ok).toBe(false);
    expect(validatePatch(transactionObject, { reviewed: "yes" }).ok).toBe(false);
    expect(validatePatch(transactionObject, { notes: "x".repeat(2_001) }).ok).toBe(false);
    expect(validatePatch(transactionObject, {}).ok).toBe(false);
    expect(validatePatch(transactionObject, [1]).ok).toBe(false);
  });
});

describe("patchSchema", () => {
  it("lists exactly the editable fields", () => {
    const schema = patchSchema(transactionObject);
    expect(Object.keys(schema.properties as object).sort()).toEqual(
      ["categoryId", "countAsSpending", "date", "goalId", "merchant", "notes", "reviewed"].sort(),
    );
    expect(schema.additionalProperties).toBe(false);
  });

  it("allows null only where the definition does", () => {
    const props = patchSchema(transactionObject).properties as Record<string, unknown>;
    expect(props.categoryId).toEqual({
      anyOf: [{ type: "string", minLength: 1 }, { type: "null" }],
    });
    expect(props.notes).toEqual({ type: "string", maxLength: 2_000 });
  });
});

describe("preferences object", () => {
  it("has one editable property per preference", () => {
    expect(Object.keys(preferencesObject.properties)).toEqual(Object.keys(PREFERENCES));
  });

  it.each([
    { showCents: true },
    { showCents: "yes" },
    { spendingChart: "difference" },
    { spendingChart: "band" },
    { spendingChart: "pie" },
    { compareTo: 3 },
    { unknown: true },
  ])("agrees with parsePreferencePatch on %o", (body) => {
    expect(validatePatch(preferencesObject, body).ok).toBe(parsePreferencePatch(body).ok);
  });
});
