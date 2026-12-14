import { PREFERENCES, type PreferenceSpec } from "../preferences/registry.ts";
import type { ObjectDefinition, Property } from "./define.ts";

const property = (spec: PreferenceSpec): Property => {
  const base = { column: "value_json", editable: true } as const;
  if (spec.type === "boolean") return { ...base, kind: "boolean" };
  if (spec.type === "enum") return { ...base, kind: "enum", values: spec.values };
  return { ...base, kind: "number", min: spec.min, max: spec.max };
};

export const preferencesObject: ObjectDefinition = {
  name: "preferences",
  table: "preferences",
  key: "key",
  properties: Object.fromEntries(
    Object.entries(PREFERENCES).map(([key, spec]) => [key, property(spec)]),
  ),
};
