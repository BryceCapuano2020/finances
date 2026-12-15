import type { Args, ChangeRow, IsoDate } from "@finances/core";
import type { OverridableLedger } from "../db/ledger.ts";

export type Scope = "ledger:read" | "ledger:write";

export const TOOL_ORDER = [
  "get_overview",
  "list_accounts",
  "get_reference",
  "search_transactions",
  "find_duplicates",
  "get_spending",
  "get_cash_flow",
  "get_net_worth",
  "get_recurring",
  "get_investments",
  "get_plan",
  "get_review_queue",
  "list_changes",
  "update_transactions",
  "link_transactions",
  "delete_transactions",
  "save_rule",
  "reorder_rules",
  "apply_rules",
  "set_plan",
  "save_category",
  "merge_categories",
  "save_tag",
  "save_goal",
  "save_saved_filter",
  "update_account",
  "decide",
  "import_statement",
  "delete_item",
  "undo_change",
  "set_preferences",
  "merge_transactions",
  "merge_accounts",
] as const;

interface Hints {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: false;
}

export interface ConnectionInfo {
  id: string;
  clientId: string;
  clientName: string;
  scopes: Scope[];
  accountIds: "all" | string[];
  dailyRowCap: number;
}

export type AgentLedger = OverridableLedger;

export interface ToolContext {
  ledger: AgentLedger;
  connection: ConnectionInfo;
  now: string;
  today: IsoDate;
  allows(accountId: string): boolean;
}

type ToolErrorCode =
  | "invalid_input"
  | "not_found"
  | "ambiguous_name"
  | "account_not_allowed"
  | "amount_mismatch"
  | "insufficient_scope"
  | "dry_run_required"
  | "preview_mismatch"
  | "preview_expired"
  | "daily_limit"
  | "call_limit"
  | "too_many_rows"
  | "idempotency_conflict"
  | "stale"
  | "already_undone"
  | "sync_not_undoable"
  | "import_has_feed"
  | "import_unbalanced"
  | "bank_row"
  | "linked_row";

export interface ToolError {
  code: ToolErrorCode;
  message: string;
  fix: string;
  example?: unknown;
  closest?: string[];
  candidates?: { id: string; name: string }[];
  details?: Record<string, unknown>;
}

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: ToolError };

export const ok = <T>(value: T): Outcome<T> => ({ ok: true, value });
export const fail = (error: ToolError): Outcome<never> => ({ ok: false, error });

interface ToolBase {
  name: string;
  title: string;
  description: string;
  input: Args;
  annotations: Hints;
  example?: Record<string, unknown>;
  normalize?(args: Record<string, unknown>): Record<string, unknown>;
}

export interface ReadToolDef<I, O> extends ToolBase {
  scope: "ledger:read";
  output: Args;
  run(input: I, ctx: ToolContext): Promise<Outcome<O>>;
}

export interface WritePlan<Ops> {
  ops: Ops;
  preview: ChangeRow[];
  report?: unknown[];
  rows: number;
  summary: string;
}

export interface WriteToolDef<I, Ops> extends ToolBase {
  scope: "ledger:write";
  limits: "counted" | "exempt";
  previewRequired?: boolean;
  plan(input: I, ctx: ToolContext): Promise<Outcome<WritePlan<Ops>>>;
  apply(ops: Ops, ctx: ToolContext): Promise<Outcome<{ changeId: string | null }>>;
}

export type ToolDef = ReadToolDef<unknown, unknown> | WriteToolDef<unknown, unknown>;

export const defineTool = <I, O>(def: Omit<ReadToolDef<I, O>, "scope">): ReadToolDef<I, O> => ({
  ...def,
  scope: "ledger:read",
});

export const defineWriteTool = <I, Ops>(
  def: Omit<WriteToolDef<I, Ops>, "scope">,
): WriteToolDef<I, Ops> => ({ ...def, scope: "ledger:write" });

export const isWrite = (tool: ToolDef): tool is WriteToolDef<unknown, unknown> =>
  tool.scope === "ledger:write";

export interface WriteResult {
  change_id: string | null;
  dry_run: boolean;
  rows_changed: number;
  rows: {
    entity: string;
    entity_id: string;
    field: string;
    before: unknown;
    after: unknown;
    label?: string;
  }[];
  more_rows: number;
  report?: unknown[];
  summary: string;
  preview_handle?: string;
  expires_at?: string;
  daily_rows_left: number;
}
