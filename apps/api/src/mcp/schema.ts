import { type Args, argsSchema, outputSchema, validateArgs } from "@finances/core";
import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { isWrite, type ToolDef } from "./contract.ts";
import { WRITE_RESULT } from "./shapes.ts";

type Input = Record<string, unknown>;

type Json = Record<string, unknown>;

const PAIR_REPORTS = new Set(["merge_transactions", "merge_accounts"]);

const compact = (schema: unknown): unknown => {
  if (Array.isArray(schema)) return schema.map(compact);
  if (typeof schema !== "object" || schema === null) return schema;
  const { anyOf, ...rest } = schema as Json & { anyOf?: Json[] };
  const [value, none] = anyOf ?? [];
  if (anyOf?.length === 2 && none?.type === "null" && typeof value?.type === "string") {
    if (!("enum" in value) && !("const" in value))
      return compact({ ...rest, ...value, type: [value.type, "null"] });
  }
  return Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, compact(v)]));
};

export const servedOutput = (tool: ToolDef): Json => {
  if (!isWrite(tool)) return compact(outputSchema(tool.output)) as Json;
  const full = outputSchema(WRITE_RESULT) as Json & { properties: Record<string, Json> };
  const { report, ...properties } = full.properties;
  return compact({
    ...full,
    properties: {
      ...properties,
      rows: { ...properties.rows, items: { type: "object" } },
      ...(PAIR_REPORTS.has(tool.name) ? { report } : {}),
    },
  }) as Json;
};

export const servedAnnotations = ({ idempotentHint, ...hints }: ToolDef["annotations"]) =>
  idempotentHint ? { ...hints, idempotentHint } : hints;

export const standardSchema = (
  args: Args,
  json: Json = argsSchema(args),
): StandardSchemaWithJSON<Input, Input> => {
  return {
    "~standard": {
      version: 1,
      vendor: "finances",
      validate: (value) => {
        const checked = validateArgs<Input>(args, value ?? {});
        return checked.ok ? { value: checked.value } : { issues: [{ message: checked.error }] };
      },
      jsonSchema: { input: () => json, output: () => json },
    },
  };
};
