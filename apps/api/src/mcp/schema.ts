import { type Args, argsSchema, outputSchema, validateArgs } from "@finances/core";
import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { isWrite, type ToolDef } from "./contract.ts";
import { WRITE_RESULT, writeInput } from "./shapes.ts";

type Input = Record<string, unknown>;

type Json = Record<string, unknown>;

const PAIR_REPORTS = new Set(["merge_transactions", "merge_accounts"]);

const SKIPPABLE = new Set(["properties", "required"]);
const isEmpty = (v: unknown) => typeof v === "object" && v !== null && Object.keys(v).length === 0;

const compact = (schema: unknown): unknown => {
  if (Array.isArray(schema)) return schema.map(compact);
  if (typeof schema !== "object" || schema === null) return schema;
  const { anyOf, ...rest } = schema as Json & { anyOf?: Json[] };
  const [value, none] = anyOf ?? [];
  if (anyOf?.length === 2 && none?.type === "null" && typeof value?.type === "string") {
    if (!("enum" in value) && !("const" in value))
      return compact({ ...rest, ...value, type: [value.type, "null"] });
  }
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([k, v]) => !(SKIPPABLE.has(k) && isEmpty(v)))
      .map(([k, v]) => [k, compact(v)]),
  );
};

export const servedOutput = (tool: ToolDef): Json => {
  if (!isWrite(tool)) return compact(outputSchema(tool.output)) as Json;
  const own = PAIR_REPORTS.has(tool.name) ? { report: WRITE_RESULT.report } : {};
  return compact(outputSchema(own)) as Json;
};

export const servedAnnotations = ({ idempotentHint, ...hints }: ToolDef["annotations"]) =>
  idempotentHint ? { ...hints, idempotentHint } : hints;

const SAID_ONCE = [
  "dry_run",
  "idempotency_key",
  "preview_handle",
  "expected",
  "run_id",
  "response_format",
];

export const SHARED_ARGUMENTS =
  "Every write tool answers change_id (null when nothing was written), dry_run, rows_changed, rows (entity, entity_id, field, before, after, label), more_rows (rows not listed), summary and daily_rows_left, and preview_handle and expires_at when a dry run must be confirmed (over 100 rows, and always for merge_accounts). Write tools take these. dry_run: preview only, writes nothing. idempotency_key: a replay returns the first result. preview_handle: from a dry run, needed above 100 rows. expected: { entity_id: { field: before } } from a dry run. run_id: a run from start_run. In read tools, response_format detailed adds raw fields.";

const saidOnce = (tool: ToolDef, name: string) =>
  SAID_ONCE.includes(name) && (isWrite(tool) || name === "response_format");

const unsaid = (tool: ToolDef, fields: Record<string, Json>) =>
  Object.fromEntries(
    Object.entries(fields).map(([name, schema]) => {
      const { description, ...rest } = schema;
      return [name, saidOnce(tool, name) ? rest : schema];
    }),
  );

export const servedInput = (tool: ToolDef): Json => {
  const json = argsSchema(isWrite(tool) ? writeInput(tool.input) : tool.input) as Json;
  return Object.fromEntries(
    Object.entries(json).map(([k, v]) => [
      k,
      k === "properties" ? unsaid(tool, v as Record<string, Json>) : v,
    ]),
  );
};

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
