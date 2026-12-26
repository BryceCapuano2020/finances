export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type ChangeRecord = { [field: string]: JsonValue };

export type ChangeEntity =
  | "transaction"
  | "category"
  | "rule"
  | "goal"
  | "budget_line"
  | "account"
  | "setting"
  | "connection"
  | "payback_link"
  | "transfer_link";

export type ChangeActor =
  | { kind: "user" }
  | { kind: "rule"; ruleId: string; name: string }
  | { kind: "sync"; source: string; name?: string }
  | { kind: "agent"; clientId: string; name: string; connectionId?: string };

export interface AgentCall {
  tool: string;
  summary: string;
  sessionId?: string;
  runSessionId?: string;
  idempotency?: { key: string; hash: string };
  usage?: { bucket: string; rows: number };
}

export const OBJECT_KINDS = ["transaction", "merchant", "category", "account", "rule"] as const;

export type ObjectKind = (typeof OBJECT_KINDS)[number];

export interface ObjectRef {
  kind: ObjectKind;
  id: string;
}

export interface ChangeFilter {
  object?: ObjectRef;
  connection?: string;
  tool?: string;
  sessionId?: string;
  from?: string;
  to?: string;
}

export const WHOLE_RECORD = "*";

export interface ChangeRow {
  entity: ChangeEntity;
  entityId: string;
  field: string;
  before: JsonValue;
  after: JsonValue;
  label?: string;
  date?: string;
  amountCents?: number;
  /** A schedule row's account before and after the change, which a one-field row does not hold. */
  accountIds?: (string | null)[];
}

export interface SyncCounts {
  added: number;
  updated: number;
  removed: number;
}

export interface ChangeBatch {
  id: string;
  at: string;
  actor: ChangeActor;
  rows: ChangeRow[];
  undoneBy?: string;
  undoes?: string;
  relink?: true;
  counts?: SyncCounts;
  connectionId?: string;
  runOwner?: string;
  sessionId?: string;
  run?: { id: string; name: string };
  tool?: string;
  summary?: string;
}

export interface ChangeSummary {
  what: string;
  field: string | null;
  from: string | null;
  to: string;
}
