import type { ChangeRecord, ChangeRow } from "../changes/types.ts";
import type { ObjectName } from "../objects/define.ts";
import type { Validated } from "../objects/validate.ts";

export interface RowRef {
  table: string;
  key: ChangeRecord;
}

export type Op =
  | { kind: "upsert"; table: string; key: ChangeRecord; values: ChangeRecord }
  | { kind: "delete"; table: string; key: ChangeRecord };

export interface Plan {
  ops: Op[];
  preview: ChangeRow[];
}

export type CommandError = { code: "not_found" | "invalid_input"; message: string };

export type Planned = { ok: true; plan: Plan } | ({ ok: false } & CommandError);

export interface Command<Input> {
  name: string;
  object: ObjectName;
  destructive: boolean;
  parse(raw: unknown): Validated<Input>;
  reads(input: Input): RowRef[];
  plan(rows: (ChangeRecord | null)[], input: Input, now: string): Planned;
}
