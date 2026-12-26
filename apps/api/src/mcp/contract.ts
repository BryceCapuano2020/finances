import type { Args, ChangeRow, IsoDate, SeenWorth } from "@finances/core";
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
  "get_schedule",
  "get_investments",
  "get_plan",
  "get_review_queue",
  "get_paybacks",
  "list_changes",
  "start_run",
  "get_run",
  "get_holdings",
  "export_data",
  "update_transactions",
  "split_transaction",
  "link_transactions",
  "delete_transactions",
  "save_rule",
  "reorder_rules",
  "apply_rules",
  "set_plan",
  "save_category",
  "merge_categories",
  "save_tag",
  "save_saved_filter",
  "add_transaction",
  "create_account",
  "delete_account",
  "set_balance",
  "update_account",
  "decide",
  "set_bill",
  "save_schedule_entry",
  "decide_schedule_entry",
  "delete_schedule_entry",
  "import_statement",
  "delete_item",
  "undo_change",
  "set_preferences",
  "merge_transactions",
  "merge_accounts",
  "list_connections",
  "sync_now",
  "undo_sync_run",
  "resume_connection",
  "mark_repaired",
  "get_bank_matches",
  "decide_bank_matches",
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

export interface ConnectionView {
  id: string;
  institution: string;
  status: string;
  history_ready: boolean;
  last_checked: string | null;
  error: string | null;
  newest_run_id: string | null;
  consent_expires_at: string | null;
  new_accounts: boolean;
  waiting: boolean;
  matching: boolean;
  moving_history?: { done: number; total: number };
}

interface SyncRunView {
  run_id: string;
  connection_id: string;
  counts: Record<string, number>;
}

export type SyncOutcome =
  | { status: "running" }
  | { status: "done"; ok: boolean; error: string | null; runs: SyncRunView[] };

export interface RunView {
  run_id: string;
  connection_id: string;
  institution: string;
  counts: Record<string, number>;
  link: boolean;
}

interface UndoneRun {
  skipped: number;
  dropped?: number;
  waiting?: number;
  change_id: string | null;
}

export interface PlaidPort {
  connections(): Promise<Outcome<ConnectionView[]>>;
  syncing(): Promise<boolean>;
  sync(connectionId: string | null): Promise<Outcome<SyncOutcome>>;
  run(runId: string, dropEdits?: number): Promise<Outcome<RunView>>;
  undoRun(runId: string, dropEdits?: number): Promise<Outcome<UndoneRun>>;
  resume(connectionId: string): Promise<Outcome<null>>;
  markRepaired(
    connectionId: string,
    addedAccounts: boolean,
  ): Promise<Outcome<{ added: { id: string; name: string }[] | null; waiting: string[] }>>;
  bankMatches(connectionId: string): Promise<Outcome<BankMatches>>;
  checkMatches(connectionId: string, picks: MatchPicks): Promise<Outcome<null>>;
  confirmMatches(connectionId: string, picks: MatchPicks): Promise<Outcome<null>>;
  matchedAlready(connectionId: string, picks: MatchPicks): Promise<Outcome<boolean>>;
  runningMatch(connectionId: string): Promise<Outcome<RunningMatch>>;
  discardableMatches(connectionId: string): Promise<Outcome<string[]>>;
  discardMatches(connectionId: string): Promise<Outcome<null>>;
}

export interface MatchPicks {
  matches: Record<string, string | null>;
  seen?: SeenWorth;
  likelyAccepted?: string[];
  parts?: Record<string, string>;
  finished?: string[];
}

interface RunningMatch {
  undoing: boolean;
  picks: Record<string, string | null>;
  paired: string[];
}

export interface BankMatches {
  itemId: string;
  status: string;
  historyReady: boolean;
  accounts: { plaidAccount: string; name: string; cents: number | null }[];
  netWorthCents: number;
  earlierCents: Record<string, number | null>;
  wholes: {
    id: string;
    name: string;
    cents: number;
    since: string | null;
    asOf: string | null;
    counted: { name: string; cents: number; on: string }[];
  }[];
}

export interface DataPort {
  tables: readonly string[];
  rows(table: string, after: number): Promise<(Record<string, unknown> & { page_at: number })[]>;
  csv(): Promise<string>;
}

export interface ToolContext {
  data?: DataPort;
  ledger: AgentLedger;
  plaid?: PlaidPort;
  connection: ConnectionInfo;
  now: string;
  today: IsoDate;
  timeZone?: string | undefined;
  allows(accountId: string): boolean;
  /** The change this call claimed its key and daily rows with, once it has written one. */
  claimedChange(): string | null;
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
  | "linked_row"
  | "plaid_not_configured"
  | "conflict";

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
  removed?(args: Record<string, unknown>): string | null;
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

export interface Applied {
  changeId: string | null;
  summary?: string;
  preview?: ChangeRow[];
  /** A stand-in reply while another call does the work. Never stored under the key. */
  transient?: boolean;
}

export interface WriteToolDef<I, Ops> extends ToolBase {
  scope: "ledger:write";
  limits: "counted" | "exempt";
  previewRequired?: boolean;
  plan(input: I, ctx: ToolContext, dryRun?: boolean): Promise<Outcome<WritePlan<Ops>>>;
  apply(ops: Ops, ctx: ToolContext): Promise<Outcome<Applied>>;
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
