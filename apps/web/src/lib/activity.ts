import {
  type AmountTone,
  type Category,
  type ChangeActor,
  type ChangeBatch,
  type ChangeGroup,
  type ChangeRow,
  type ChangeSummary,
  changeSummary,
  fieldLabel,
  groupChanges,
  groupUndoRows,
  inverseRows,
  isLinkRow,
  isUndoable,
  linkItem,
  linkStates,
  movedCents,
  movedTone,
  type NameOf,
  rowAmountCents,
  rowTone,
  showValue,
  type Tag,
  visibleRows,
  WHOLE_RECORD,
} from "@finances/core";
import { monthLabel, shortDate } from "./dates.ts";
import { formatCents, moneyOptions, signed } from "./format.ts";

type ActorKind = ChangeActor["kind"];

export interface ActorView {
  kind: ActorKind;
  name: string;
}

export interface DayGroup {
  date: string;
  batches: ChangeBatch[];
}

export interface Money {
  text: string;
  inflow: boolean;
}

const moneyView = (cents: number | null | undefined, tone: AmountTone | null): Money | null =>
  cents === null || cents === undefined || tone === null
    ? null
    : {
        text: tone === "neutral" ? formatCents(cents) : signed(cents),
        inflow: tone === "in",
      };

export const batchMoney = (batch: ChangeBatch): Money | null =>
  moneyView(movedCents(batch), movedTone(batch));

export interface RowView {
  key: string;
  date: string;
  item: string;
  field: string;
  before: string;
  after: string;
  amount: Money | null;
}

export const PREVIEW_ROWS = 5;

const CATEGORY_FIELDS = new Set(["category_id", "into_id", "from_id"]);
const FLAG_FIELDS = new Set([
  "reviewed",
  "hidden",
  "disabled",
  "rollover",
  "confirmed",
  "dismissed",
  "count_as_spending",
  "category_override",
  "kind_from_user",
]);
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const nameLookup =
  (categories: Category[], tags: Tag[] = []): NameOf =>
  (field, value) => {
    if (CATEGORY_FIELDS.has(field)) {
      if (value === null) return "Uncategorized";
      return categories.find((c) => c.id === value)?.name ?? "Deleted category";
    }
    if (field === "tag_ids") {
      if (Array.isArray(value)) return value.length === 0 ? "None" : undefined;
      return tags.find((t) => t.id === value)?.name ?? "Deleted tag";
    }
    if (field === "value_json" && (value === "true" || value === "false"))
      return value === "true" ? "Yes" : "No";
    if (FLAG_FIELDS.has(field) && (value === 0 || value === 1 || typeof value === "boolean"))
      return value ? "Yes" : "No";
    return undefined;
  };

export const actorView = (actor: ChangeActor): ActorView => {
  if (actor.kind === "user") return { kind: "user", name: "You" };
  if (actor.kind === "rule") return { kind: "rule", name: actor.name };
  if (actor.kind === "agent") return { kind: "agent", name: actor.name };
  return { kind: "sync", name: actor.source === "plaid" ? "Plaid sync" : sentence(actor.source) };
};

const clock = (at: string): Date => new Date(at);

const pad = (n: number): string => String(n).padStart(2, "0");

export const timeLabel = (at: string): string => {
  const d = clock(at);
  const hour = d.getHours() % 12 || 12;
  return `${hour}:${pad(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}`;
};

const dayOf = (at: string): string => {
  const d = clock(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const groupBatchesByDay = (batches: ChangeBatch[]): DayGroup[] => {
  const groups: DayGroup[] = [];
  for (const batch of batches) {
    const date = dayOf(batch.at);
    const last = groups.at(-1);
    if (last?.date === date) last.batches.push(batch);
    else groups.push({ date, batches: [batch] });
  }
  return groups;
};

export const dayLabel = shortDate;

export const batchSummary = (batch: ChangeBatch, nameOf: NameOf): ChangeSummary => {
  const summary = changeSummary(batch, nameOf, moneyOptions());
  if (!batch.undoes) return summary;
  if (summary.to === "Created") return { ...summary, to: "Restored" };
  return { ...summary, what: `Undo ${summary.what}` };
};

const rowDate = (date: string | undefined): string => {
  if (!date) return "";
  return date.length === 7 ? monthLabel(date) : shortDate(date);
};

export const rowView = (
  row: ChangeRow,
  nameOf: NameOf,
  index: number,
  linkState?: string,
): RowView => {
  const whole = row.field === WHOLE_RECORD || linkState !== undefined;
  const link = linkState !== undefined;
  return {
    key: `${row.entityId}:${row.field}:${index}`,
    date: rowDate(row.date),
    item: link ? linkItem(row) : (row.label ?? row.entityId),
    field: link
      ? linkState
      : whole
        ? row.after === null
          ? "Deleted"
          : "Created"
        : fieldLabel(row.field),
    before: whole ? "" : showValue(row.field, row.before, nameOf, moneyOptions()),
    after: whole ? "" : showValue(row.field, row.after, nameOf, moneyOptions()),
    amount: moneyView(rowAmountCents(row), rowTone(row)),
  };
};

export const detailViews = (rows: ChangeRow[], nameOf: NameOf): RowView[] => {
  const states = linkStates(rows);
  const seen = new Set<string>();
  return visibleRows(rows)
    .filter((row) => {
      if (!isLinkRow(row)) return true;
      if (seen.has(row.entityId)) return false;
      seen.add(row.entityId);
      return true;
    })
    .map((row, i) => rowView(row, nameOf, i, states.get(row.entityId)));
};

export const markUndone = (batches: ChangeBatch[], id: string, undoneBy: string): ChangeBatch[] =>
  batches.map((b) => (b.id === id ? { ...b, undoneBy } : b));

export const isRunBatch = (batch: ChangeBatch): boolean =>
  batch.actor.kind === "sync" && batch.sessionId !== undefined && batch.undoes === undefined;

export type DayEntry =
  | { kind: "batch"; batch: ChangeBatch }
  | { kind: "group"; group: ChangeGroup }
  | { kind: "run"; sessionId: string; batches: ChangeBatch[] }
  | { kind: "session"; sessionId: string; batches: ChangeBatch[] };

export const dayEntries = (batches: ChangeBatch[]): DayEntry[] => {
  const entries: DayEntry[] = [];
  for (const item of groupChanges(batches)) {
    if (item.kind === "group") {
      entries.push(item);
      continue;
    }
    const { batch } = item;
    const last = entries.at(-1);
    const kind = isRunBatch(batch) ? "run" : "session";
    if (batch.sessionId && last?.kind === kind && last.sessionId === batch.sessionId)
      last.batches.push(batch);
    else if (batch.sessionId) entries.push({ kind, sessionId: batch.sessionId, batches: [batch] });
    else entries.push({ kind: "batch", batch });
  }
  return entries;
};

export const shownBatches = (batches: ChangeBatch[]): ChangeBatch[] => {
  const listed = new Set(batches.map((b) => b.id));
  return batches.filter((b) => !b.undoes || !listed.has(b.undoes));
};

export const sessionPending = (batches: ChangeBatch[]): ChangeBatch[] =>
  batches.filter((b) => !b.undoes && b.undoneBy === undefined && isUndoable(b));

export const sessionKey = (id: string): string => `session:${id}`;

export const skippedLabel = (count: number): string => `${count} skipped, changed since`;

export interface UndoResult {
  batches: ChangeBatch[];
  skipped: ChangeRow[];
}

export const applyUndo = (current: ChangeBatch[], result: UndoResult): ChangeBatch[] => {
  const made = [...result.batches].sort((a, b) => b.at.localeCompare(a.at));
  const marked = made.reduce(
    (list, m) =>
      m.undoes
        ? markUndone(
            list.map(({ undoneBy, ...rest }) =>
              undoneBy === m.undoes ? rest : { ...rest, ...(undoneBy ? { undoneBy } : {}) },
            ),
            m.undoes,
            m.id,
          )
        : list,
    current,
  );
  return [...made, ...marked];
};

export const demoUndo = (
  batch: ChangeBatch,
  id: string,
  at: string,
  changedSince: (row: ChangeRow) => boolean = () => false,
): { batch: ChangeBatch; skipped: ChangeRow[] } => {
  const rows = inverseRows(batch);
  const stale = new Set(rows.filter(changedSince).map((r) => r.entityId));
  return {
    batch: {
      id,
      at,
      actor: { kind: "user" },
      undoes: batch.id,
      rows: rows.filter((r) => !stale.has(r.entityId)),
    },
    skipped: rows.filter((r) => stale.has(r.entityId)),
  };
};

export const undoneAt = (batch: ChangeBatch, batches: ChangeBatch[]): string | null => {
  const undoer = batches.find((b) => b.id === batch.undoneBy);
  return undoer ? timeLabel(undoer.at) : null;
};

export const groupId = (group: ChangeGroup): string => `group:${group.id}`;

export const groupCount = (group: ChangeGroup): string => `${group.batches.length} changes`;

export const groupSummary = (group: ChangeGroup, nameOf: NameOf): ChangeSummary => {
  const newest = group.batches[0] as ChangeBatch;
  const net = changeSummary(
    { ...newest, rows: group.rows.length ? group.rows : newest.rows },
    nameOf,
    moneyOptions(),
  );
  if (group.noNet) return { ...net, from: null, to: "No net change" };
  if (group.created) return { ...net, from: null, to: "Created" };
  return net;
};

export const createdValue = (group: ChangeGroup, nameOf: NameOf): string | null => {
  const after = group.rows[0]?.after;
  if (!group.created || !after || typeof after !== "object" || Array.isArray(after)) return null;
  const fields = Object.entries(after).slice(1);
  const [field, value] = fields[0] ?? [];
  return fields.length === 1 && field !== undefined && value !== undefined
    ? showValue(field, value, nameOf, moneyOptions())
    : null;
};

export const groupUndoBatch = (group: ChangeGroup, id: string, at: string): ChangeBatch => ({
  id,
  at,
  actor: { kind: "user" },
  undoes: group.id,
  rows: groupUndoRows(group),
});

export const applyGroupUndo = (
  current: ChangeBatch[],
  ids: string[],
  made: ChangeBatch,
): ChangeBatch[] => [
  made,
  ...current.map((b) => (ids.includes(b.id) ? { ...b, undoneBy: made.id } : b)),
];
