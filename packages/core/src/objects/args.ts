import { shortMessage } from "../short-message.ts";
import type { Property } from "./define.ts";
import { propertySchema } from "./schema.ts";
import { propertyError, type Validated } from "./validate.ts";

interface Shared {
  optional?: boolean;
  description?: string;
}

export type ScalarArg = Omit<Property, "column" | "editable"> & Shared;
export type ObjectArg = { kind: "object"; fields: Args; nullable?: boolean } & Shared;
export type ListArg = { kind: "list"; of: Arg; maxItems?: number; nullable?: boolean } & Shared;
export type AnyArg = { kind: "any"; nullable?: never } & Shared;
export type Arg = ScalarArg | ObjectArg | ListArg | AnyArg;
export type Args = Readonly<Record<string, Arg>>;

type Schema = Record<string, unknown>;

export const argOf = (property: Property, extra: Shared = {}): ScalarArg => {
  const { column: _column, editable: _editable, ...rest } = property;
  return { ...rest, ...extra };
};

const described = (arg: Arg, schema: Schema): Schema =>
  arg.description ? { ...schema, description: arg.description } : schema;

const nullable = (arg: Arg, schema: Schema): Schema =>
  arg.nullable ? { anyOf: [schema, { type: "null" }] } : schema;

const argSchema = (arg: Arg): Schema => {
  if (arg.kind === "any") return described(arg, {});
  if (arg.kind === "object") return described(arg, nullable(arg, argsSchema(arg.fields)));
  if (arg.kind === "list") {
    const items = { type: "array", items: argSchema(arg.of) };
    return described(
      arg,
      nullable(arg, arg.maxItems ? { ...items, maxItems: arg.maxItems } : items),
    );
  }
  return described(arg, propertySchema(arg as Property));
};

export const argsSchema = (args: Args): Schema => {
  const required = Object.entries(args)
    .filter(([, a]) => !a.optional)
    .map(([name]) => name);
  return {
    type: "object",
    additionalProperties: false,
    ...(required.length ? { required } : {}),
    properties: Object.fromEntries(Object.entries(args).map(([name, a]) => [name, argSchema(a)])),
  };
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const argError = (path: string, arg: Arg, value: unknown): string | null => {
  if (arg.kind === "any") return null;
  if (value === null && arg.kind !== "object" && arg.kind !== "list")
    return propertyError(path, arg as Property, value);
  if (value === null) return arg.nullable ? null : `${path} cannot be null`;
  if (arg.kind === "object")
    return isRecord(value)
      ? fieldsError(`${path}.`, arg.fields, value)
      : `${path} must be an object`;
  if (arg.kind === "list") {
    if (!Array.isArray(value)) return `${path} must be a list`;
    if (arg.maxItems !== undefined && value.length > arg.maxItems)
      return `${path} has more than ${arg.maxItems} items`;
    for (const [i, item] of value.entries()) {
      const error = argError(`${path}[${i}]`, arg.of, item);
      if (error) return error;
    }
    return null;
  }
  return propertyError(path, arg as Property, value);
};

const fieldsError = (prefix: string, args: Args, value: Record<string, unknown>) => {
  for (const name of Object.keys(value))
    if (!args[name]) return `${prefix}${name} is not a known argument`;
  for (const [name, arg] of Object.entries(args)) {
    if (value[name] === undefined) {
      if (arg.optional) continue;
      return `${prefix}${name} is required`;
    }
    const error = argError(`${prefix}${name}`, arg, value[name]);
    if (error) return error;
  }
  return null;
};

export const validateArgs = <T = Record<string, unknown>>(
  args: Args,
  raw: unknown,
): Validated<T> => {
  if (!isRecord(raw)) return { ok: false, error: "arguments must be an object" };
  const error = fieldsError("", args, raw);
  return error ? { ok: false, error: shortMessage(error) } : { ok: true, value: raw as T };
};

const INPUT_ONLY = new Set([
  "additionalProperties",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
]);

const loosened = (schema: unknown): unknown => {
  if (Array.isArray(schema)) return schema.map(loosened);
  if (!isRecord(schema)) return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([k, v]) => !INPUT_ONLY.has(k) || isRecord(v))
      .map(([k, v]) => [k, loosened(v)]),
  );
};

export const outputSchema = (args: Args): Schema => loosened(argsSchema(args)) as Schema;
