import { inverseRows } from "./inverse.ts";
import { type ChangeBatch, type ChangeRow, type JsonValue, WHOLE_RECORD } from "./types.ts";

export interface ChangeGroup {
  id: string;
  batches: ChangeBatch[];
  rows: ChangeRow[];
  created: boolean;
  noNet: boolean;
  undoneBy?: string;
}

export type ChangeEntry =
  | { kind: "batch"; batch: ChangeBatch }
  | { kind: "group"; group: ChangeGroup };

const same = (a: JsonValue, b: JsonValue) => JSON.stringify(a) === JSON.stringify(b);

const targetOf = (batch: ChangeBatch): string | null => {
  const [first] = batch.rows;
  if (!first || batch.counts || batch.sessionId || batch.undoes) return null;
  if (batch.actor.kind !== "user" && batch.actor.kind !== "agent") return null;
  const target = `${first.entity}:${first.entityId}`;
  return batch.rows.every((r) => `${r.entity}:${r.entityId}` === target) ? target : null;
};

const actorKey = (batch: ChangeBatch) =>
  `${batch.actor.kind === "agent" ? `agent:${batch.actor.clientId}` : batch.actor.kind}|${batch.undoneBy ?? ""}`;

const isRecord = (value: JsonValue): value is { [key: string]: JsonValue } =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const finalRecord = (rows: ChangeRow[]): JsonValue => {
  let state = null as JsonValue;
  for (const row of rows) {
    if (row.field === WHOLE_RECORD) state = row.after;
    else if (isRecord(state)) state = { ...state, [row.field]: row.after };
  }
  return state;
};

const netRows = (oldestFirst: ChangeBatch[]): { rows: ChangeRow[]; created: boolean } => {
  const all = oldestFirst.flatMap((b) => b.rows);
  const [first] = all;
  if (first?.field === WHOLE_RECORD && first.before === null) {
    const after = finalRecord(all);
    return { rows: after === null ? [] : [{ ...first, after }], created: after !== null };
  }
  const byField = new Map<string, ChangeRow>();
  for (const row of all) {
    const start = byField.get(row.field);
    byField.set(row.field, start ? { ...start, after: row.after } : row);
  }
  return { rows: [...byField.values()].filter((r) => !same(r.before, r.after)), created: false };
};

const toGroup = (newestFirst: ChangeBatch[]): ChangeGroup => {
  const { rows, created } = netRows([...newestFirst].reverse());
  return {
    id: newestFirst[0]?.id ?? "",
    batches: newestFirst,
    rows,
    created,
    noNet: rows.length === 0,
    ...(newestFirst[0]?.undoneBy ? { undoneBy: newestFirst[0].undoneBy } : {}),
  };
};

export const groupUndoRows = (group: ChangeGroup): ChangeRow[] =>
  inverseRows({ ...(group.batches[0] as ChangeBatch), rows: group.rows });

export const groupChanges = (batches: ChangeBatch[]): ChangeEntry[] => {
  const entries: ChangeEntry[] = [];
  let run: ChangeBatch[] = [];
  let key: string | null = null;
  const flush = () => {
    if (run.length > 1) entries.push({ kind: "group", group: toGroup(run) });
    else for (const batch of run) entries.push({ kind: "batch", batch });
    run = [];
  };
  for (const batch of batches) {
    const target = targetOf(batch);
    const next = target && `${actorKey(batch)}|${target}`;
    if (!next || next !== key) flush();
    key = next;
    if (next) run.push(batch);
    else entries.push({ kind: "batch", batch });
  }
  flush();
  return entries;
};
