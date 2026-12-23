import {
  type ActivityEntry,
  type AmountTone,
  type ChangeBatch,
  type ChangeGroup,
  type ChangeRow,
  type ChangeSummary,
  changeSummary,
  fieldLabel,
  groupUndoRows,
  inverseRows,
  isLinkRow,
  linkItem,
  linkStates,
  movedCents,
  movedTone,
  type NameOf,
  rowAmountCents,
  rowTone,
  sessionPending,
  showValue,
  visibleRows,
  WHOLE_RECORD,
} from "@finances/core";
import { actorView, batchSummaryWith, nameLookup } from "@finances/views/category-page-history";
import { monthLabel, shortDate } from "./dates.ts";
import { formatCents, moneyOptions, signed } from "./format.ts";

export { actorView, nameLookup };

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

export const dayLabel = shortDate;

export const batchSummary = (batch: ChangeBatch, nameOf: NameOf): ChangeSummary =>
  batchSummaryWith(batch, nameOf, moneyOptions());

const rowDate = (date: string | undefined): string => {
  if (!date) return "";
  return date.length === 7 ? monthLabel(date) : shortDate(date);
};

const rowView = (row: ChangeRow, nameOf: NameOf, index: number, linkState?: string): RowView => {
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

const newestOf = (entry: ActivityEntry): ChangeBatch =>
  (entry.kind === "batch"
    ? entry.batch
    : entry.kind === "group"
      ? entry.group.batches[0]
      : entry.batches[0]) as ChangeBatch;

export interface EntryDay {
  date: string;
  entries: ActivityEntry[];
}

export const entriesByDay = (entries: ActivityEntry[]): EntryDay[] => {
  const days: EntryDay[] = [];
  for (const entry of entries) {
    const date = dayOf(newestOf(entry).at);
    const last = days.at(-1);
    if (last?.date === date) last.entries.push(entry);
    else days.push({ date, entries: [entry] });
  }
  return days;
};

export const shownBatches = (batches: ChangeBatch[]): ChangeBatch[] => {
  const listed = new Set(batches.map((b) => b.id));
  return batches.filter((b) => !b.undoes || !listed.has(b.undoes));
};

export { sessionPending };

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

const REFUSALS: ReadonlyArray<readonly [RegExp, string]> = [
  [/already undone/i, "Already undone"],
  [/cannot be undone on its own/i, "This cannot be undone on its own. Nothing was undone."],
];

export const undoRefusal = (message: string): string =>
  REFUSALS.find(([pattern]) => pattern.test(message))?.[1] ??
  "That item changed since. Nothing was undone.";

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
