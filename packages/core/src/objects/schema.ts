import type { JsonValue } from "../changes/types.ts";
import type { ObjectDefinition, Property } from "./define.ts";

type Schema = { [key: string]: JsonValue };

const base = (p: Property): Schema => {
  switch (p.kind) {
    case "cents":
    case "integer":
      return { type: "integer", ...range(p) };
    case "number":
      return { type: "number", ...range(p) };
    case "boolean":
      return { type: "boolean" };
    case "enum":
      return { type: "string", enum: [...(p.values ?? [])] };
    case "date":
      return { type: "string", format: "date" };
    case "month":
      return { type: "string", pattern: "^\\d{4}-\\d{2}$" };
    case "timestamp":
      return { type: "string", format: "date-time" };
    case "refs":
      return { type: "array", items: { type: "string" } };
    case "json":
      return { type: "object" };
    case "text":
      return p.maxLength === undefined
        ? { type: "string" }
        : { type: "string", maxLength: p.maxLength };
    default:
      return { type: "string", minLength: 1 };
  }
};

const range = (p: Property): Schema => ({
  ...(p.min === undefined ? {} : { minimum: p.min }),
  ...(p.max === undefined ? {} : { maximum: p.max }),
});

export const propertySchema = (p: Property): Schema => {
  const schema = base(p);
  return p.nullable ? { anyOf: [schema, { type: "null" }] } : schema;
};

export const patchSchema = (definition: ObjectDefinition): Schema => ({
  type: "object",
  additionalProperties: false,
  minProperties: 1,
  properties: Object.fromEntries(
    Object.entries(definition.properties)
      .filter(([, p]) => p.editable)
      .map(([name, p]) => [name, propertySchema(p)]),
  ),
});

export const recordSchema = (definition: ObjectDefinition): Schema => ({
  type: "object",
  properties: Object.fromEntries(
    Object.entries(definition.properties).map(([name, p]) => [name, propertySchema(p)]),
  ),
});
