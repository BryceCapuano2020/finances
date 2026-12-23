import { argsSchema, outputSchema } from "@finances/core";
import { isWrite, type ToolDef } from "../../src/mcp/contract.ts";
import { ordered } from "../../src/mcp/registry.ts";
import { WRITE_RESULT, writeInput } from "../../src/mcp/shapes.ts";

type Schema = { required?: string[]; properties?: Record<string, unknown> };

export interface ToolSnapshot {
  name: string;
  title: string;
  scope: string;
  annotations: object;
  input: Schema;
  output: Schema;
}

export interface ContractFile {
  version: number;
  baseline: ToolSnapshot[];
  tools: ToolSnapshot[];
}

export const snapshotTools = (tools: readonly ToolDef[]): ToolSnapshot[] =>
  ordered(tools).map((t) => ({
    name: t.name,
    title: t.title,
    scope: t.scope,
    annotations: t.annotations,
    input: argsSchema(isWrite(t) ? writeInput(t.input) : t.input) as Schema,
    output: outputSchema(isWrite(t) ? WRITE_RESULT : t.output) as Schema,
  }));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const without = (schema: unknown, keys: string[]) =>
  Object.fromEntries(Object.entries(schema as object).filter(([k]) => !keys.includes(k)));

const keepsInput = (was: unknown, now: unknown): boolean => {
  if (same(was, now)) return true;
  const [a, b] = [was, now] as Schema[];
  if (!a?.properties || !b?.properties) return false;
  return (
    same(without(a, ["properties"]), without(b, ["properties"])) &&
    Object.entries(a.properties).every(([k, v]) => keepsInput(v, b.properties?.[k]))
  );
};

const keeps = (was: Schema, now: Schema) =>
  Object.entries(was.properties ?? {}).every(([k, s]) => keepsInput(s, now.properties?.[k]));

const NESTED = ["properties", "required", "items"];

const requiredKept = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  ((a.required ?? []) as string[]).every((r) => ((b.required ?? []) as string[]).includes(r));

const grows = (was: unknown, now: unknown): boolean => {
  if (same(was, now)) return true;
  const [a, b] = [was, now] as Record<string, unknown>[];
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const [oldFields, newFields] = [a.properties, b.properties] as Record<string, unknown>[];
  return (
    same(without(a, NESTED), without(b, NESTED)) &&
    requiredKept(a, b) &&
    Object.entries(oldFields ?? {}).every(([k, v]) => grows(v, newFields?.[k])) &&
    grows(a.items, b.items)
  );
};

const keepsOutput = (was: Schema, now: Schema) => grows(was, now);

export const breakingChanges = (baseline: ToolSnapshot[], tools: ToolSnapshot[]): string[] =>
  baseline.flatMap((was) => {
    const now = tools.find((t) => t.name === was.name);
    if (!now) return [`${was.name} was removed`];
    const problems: string[] = [];
    if (now.scope !== was.scope) problems.push(`${was.name} changed scope`);
    const newlyRequired = (now.input.required ?? []).filter(
      (r) => !was.input.required?.includes(r),
    );
    if (newlyRequired.length) problems.push(`${was.name} now requires ${newlyRequired.join(", ")}`);
    if (!keeps(was.input, now.input)) problems.push(`${was.name} changed an input`);
    if (!keepsOutput(was.output, now.output)) problems.push(`${was.name} changed an output`);
    return problems;
  });

export const nextContract = (file: ContractFile, tools: ToolSnapshot[]): ContractFile =>
  breakingChanges(file.baseline, tools).length
    ? { version: file.version + 1, baseline: tools, tools }
    : { ...file, tools };
