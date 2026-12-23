import type { ChangeRecord, ChangeRow, JsonValue } from "../changes/types.ts";
import type { ObjectName } from "../objects/define.ts";
import type { Validated } from "../objects/validate.ts";
import { shortMessage } from "../short-message.ts";

export interface RowRef {
  table: string;
  key: ChangeRecord;
}

export type Op =
  | { kind: "upsert"; table: string; key: ChangeRecord; values: ChangeRecord }
  | { kind: "update"; table: string; key: ChangeRecord; values: ChangeRecord }
  | { kind: "delete"; table: string; key: ChangeRecord };

export interface Held {
  table: string;
  key: ChangeRecord;
  values: ChangeRecord | null;
}

export interface Plan {
  ops: Op[];
  holds?: Held[];
  preview?: ChangeRow[];
  report?: JsonValue[];
}

export type CommandErrorCode =
  | "not_found"
  | "invalid_input"
  | "insufficient_scope"
  | "account_not_allowed"
  | "amount_mismatch"
  | "too_many_rows"
  | "stale"
  | "import_has_feed"
  | "import_unbalanced"
  | "linked_row"
  | "already_undone"
  | "sync_not_undoable";

export type CommandError = {
  code: CommandErrorCode;
  message: string;
  details?: { [key: string]: JsonValue };
};

export type Planned = { ok: true; plan: Plan } | ({ ok: false } & CommandError);

export interface Command<Input> {
  name: string;
  object: ObjectName | "tag" | "budget" | "decision" | "saved_filter" | "statement";
  destructive: boolean;
  parse(raw: unknown): Validated<Input>;
  reads(input: Input): RowRef[];
  accounts?(rows: (ChangeRecord | null)[], input: Input): string[];
  plan(rows: (ChangeRecord | null)[], input: Input, now: string): Planned;
}

export const refused = (
  code: CommandErrorCode,
  message: string,
  details?: CommandError["details"],
) =>
  ({
    ok: false,
    code,
    message: shortMessage(message),
    ...(details ? { details } : {}),
  }) as const;
