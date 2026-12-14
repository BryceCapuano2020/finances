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
  | "setting";

export type ChangeActor =
  | { kind: "user" }
  | { kind: "rule"; ruleId: string; name: string }
  | { kind: "sync"; source: string }
  | { kind: "agent"; clientId: string; name: string };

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
  counts?: SyncCounts;
}

export interface ChangeSummary {
  what: string;
  from: string | null;
  to: string;
}
