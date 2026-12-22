import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import {
  type DismissedEdit,
  normalizePayee,
  type ScheduleEntry,
  SETTLES_PERCENT,
  within,
} from "../schedule/index.ts";
import {
  dismissedEdit,
  EDIT_REASONS,
  inputProblem,
  listArg,
  listProblem,
  parseCadence,
  type ScheduleInput,
  scheduleInputArgs,
  signProblem,
} from "./schedule-input.ts";
import { scheduleEntryOf, scheduleRecord } from "./schedule-row.ts";
import { type Command, type Held, type Op, type Planned, type RowRef, refused } from "./types.ts";

const TABLE = "schedule_entries";
const REQUIRED = ["kind", "name", "amountCents", "cadence", "anchor"] as const;

type Row = ChangeRecord | null;

const ref = (id: string): RowRef => ({ table: TABLE, key: { id } });

const save = (entry: ScheduleEntry, now: string): Op => {
  const { id, ...values } = scheduleRecord(entry, now);
  return { kind: "upsert", table: TABLE, key: { id: id as string }, values };
};

const remove = (id: string): Op => ({ kind: "delete", table: TABLE, key: { id } });

const done = (ops: Op[], holds: Held[]): Planned => ({ ok: true, plan: { ops, holds } });

const change = (row: ChangeRecord, entry: ScheduleEntry, now: string): Op => {
  const { id, ...values } = scheduleRecord(entry, now);
  const changed = Object.entries(values).filter(([column, v]) => row[column] !== v);
  return {
    kind: "update",
    table: TABLE,
    key: { id: id as string },
    values: Object.fromEntries(changed),
  };
};

const hold = (id: string, values: ChangeRecord | null = {}): Held => ({
  table: TABLE,
  key: { id },
  values,
});

const exists =
  (table: string) =>
  (id: string): Held => ({ table, key: { id }, values: {} });

/** Fields that were checked against each other must not change under one another. */
const TOGETHER = [
  ["kind", "amount_cents"],
  ["anchor", "ends_on"],
] as const;

const unchanged = (row: ChangeRecord, columns: readonly string[]) =>
  Object.fromEntries(columns.map((c) => [c, row[c] ?? null]));

const editHold = (item: SaveItem, row: ChangeRecord, entry: ScheduleEntry, now: string): Held => {
  const record = scheduleRecord(entry, now);
  const checked = TOGETHER.filter((pair) => pair.some((c) => record[c] !== row[c])).flat();
  const read = item.addPayees ? ["payees_json"] : [];
  return hold(item.id, unchanged(row, [...checked, ...read]));
};

const unknown = (id: string) => refused("not_found", `no schedule entry ${id}`);

const present = (ids: (string | null | undefined)[]) => [
  ...new Set(ids.filter((id): id is string => typeof id === "string")),
];

const accountsOfRows = (rows: Row[]) => present(rows.map((r) => r?.account_id as string | null));

type SaveItem = ScheduleInput & { id: string; create: boolean; addPayees?: string[] };

export interface SaveSchedule {
  entries: SaveItem[];
  /** Suggestions that an added entry may replace. */
  suggestionIds?: string[];
  today?: string;
  /** Plan lines that move in the same change. */
  lines?: { month: string; categoryId: string; plannedCents: number }[];
}

const saveArgs: Args = {
  entries: listArg({
    id: { kind: "id" },
    create: { kind: "boolean" },
    addPayees: scheduleInputArgs.payees,
    ...scheduleInputArgs,
  }),
  suggestionIds: { kind: "refs", optional: true },
  today: { kind: "date", optional: true },
  lines: { kind: "any", optional: true },
};

const linked = (entries: SaveItem[]) => ({
  categories: present(entries.map((e) => e.categoryId)),
  accounts: present(entries.map((e) => e.accountId)),
});

type PlanLine = NonNullable<SaveSchedule["lines"]>[number];

const lineRef = ({ month, categoryId }: PlanLine): RowRef => ({
  table: "budget_lines",
  key: { month, category_id: categoryId },
});

const moveLine = (line: PlanLine, row: Row): Op => ({
  kind: "upsert",
  ...lineRef(line),
  values: {
    planned_cents: line.plannedCents,
    rollover_cents: row?.rollover_cents ?? 0,
    source: null,
  },
});

const defined = (input: object) =>
  Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));

/** The entry one item leaves behind, or why it cannot. */
const merged = (
  item: SaveItem,
  row: Row,
  today: string,
): { entry: ScheduleEntry } | { problem: Planned } => {
  const { id, create, addPayees = [], ...input } = item;
  if (create && row) return { problem: refused("invalid_input", `an entry ${id} exists`) };
  if (!create && !row) return { problem: unknown(id) };
  const missing = create && REQUIRED.find((field) => input[field] === undefined);
  if (missing) return { problem: refused("invalid_input", `${missing} is required`) };
  const current = row
    ? scheduleEntryOf(row)
    : {
        payees: [],
        categoryId: null,
        accountId: null,
        amountVaries: false,
        amountFrom: null,
        endsOn: null,
        dismissedEdits: [],
      };
  const next = {
    ...current,
    ...defined(input),
    id,
    state: "confirmed",
    strength: null,
  } as ScheduleEntry;
  next.name = next.name.trim();
  const repriced = row && next.amountCents !== row.amount_cents;
  if (repriced && input.amountFrom === undefined) next.amountFrom = today;
  const listed = input.payees ?? (create ? [next.name] : next.payees);
  next.payees = [...new Set([...listed, ...addPayees].map((p) => p.trim()))];
  if (input.cadence) next.cadence = parseCadence(input.cadence) as ScheduleEntry["cadence"];
  const dated = input.endsOn !== undefined || input.anchor !== undefined;
  const early = dated && next.endsOn !== null && next.endsOn < next.anchor;
  const problem =
    inputProblem({ payees: next.payees }) ??
    signProblem(next) ??
    (early ? "endsOn cannot be before anchor" : null);
  return problem ? { problem: refused("invalid_input", problem) } : { entry: next };
};

const replaces = (added: ScheduleEntry[], row: Row): boolean => {
  if (!row || row.state !== "suggested") return false;
  const other = scheduleEntryOf(row);
  const payees = new Set(other.payees.map(normalizePayee));
  const alike = (e: ScheduleEntry) =>
    e.kind === other.kind ||
    (e.amountCents * other.amountCents > 0 &&
      within(other.amountCents, e.amountCents, SETTLES_PERCENT));
  return added.some((e) => alike(e) && e.payees.some((p) => payees.has(normalizePayee(p))));
};

export const saveScheduleEntry: Command<SaveSchedule> = {
  name: "save_schedule_entry",
  object: "decision",
  destructive: false,
  parse(raw) {
    const parsed = validateArgs<SaveSchedule>(saveArgs, raw);
    if (!parsed.ok) return parsed;
    const { entries } = parsed.value;
    const problem =
      listProblem(
        "entries",
        entries.map((e) => e.id),
      ) ??
      entries
        .map((e, i) => {
          const added = e.addPayees ? inputProblem({ payees: e.addPayees }) : null;
          const found = added ?? inputProblem(e as Record<string, unknown>);
          return found && `entries[${i}].${found}`;
        })
        .find(Boolean);
    return problem ? { ok: false, error: problem } : parsed;
  },
  reads: ({ entries, suggestionIds = [], lines = [] }) => {
    const { categories, accounts } = linked(entries);
    return [
      ...entries.map((e) => ref(e.id)),
      ...suggestionIds.map(ref),
      ...categories.map((id) => ({ table: "categories", key: { id } })),
      ...accounts.map((id) => ({ table: "accounts", key: { id } })),
      ...lines.map(lineRef),
    ];
  },
  accounts(rows, { entries, suggestionIds = [] }) {
    const current = rows.slice(0, entries.length);
    const added = entries.flatMap((item, i) => {
      const result = item.create ? merged(item, rows[i] ?? null, "") : null;
      return result && "entry" in result ? [result.entry] : [];
    });
    const suggestions = rows.slice(entries.length, entries.length + suggestionIds.length);
    return present([
      ...accountsOfRows([...current, ...suggestions.filter((r) => replaces(added, r))]),
      ...entries.map((e) => e.accountId),
    ]);
  },
  plan(rows, { entries, suggestionIds = [], today, lines = [] }, now) {
    const { categories, accounts } = linked(entries);
    const at = entries.length + suggestionIds.length;
    if (categories.some((_, i) => !rows[at + i]))
      return refused("invalid_input", "categoryId names no category");
    if (accounts.some((_, i) => !rows[at + categories.length + i]))
      return refused("invalid_input", "accountId names no account");
    const saved: ScheduleEntry[] = [];
    const ops: Op[] = [];
    const holds: Held[] = [
      ...categories.map(exists("categories")),
      ...accounts.map(exists("accounts")),
    ];
    for (const [i, item] of entries.entries()) {
      const row = rows[i] ?? null;
      const result = merged(item, row, today ?? now.slice(0, 10));
      if ("problem" in result) return result.problem;
      saved.push(result.entry);
      ops.push(row ? change(row, result.entry, now) : save(result.entry, now));
      holds.push(row ? editHold(item, row, result.entry, now) : hold(item.id, null));
    }
    const added = saved.filter((_, i) => entries[i]?.create);
    const named = new Set(entries.map((e) => e.id));
    const replaced = suggestionIds.filter(
      (id, i) => !named.has(id) && replaces(added, rows[entries.length + i] ?? null),
    );
    const before = at + categories.length + accounts.length;
    const planned = lines.map((line, i) => ({ line, row: rows[before + i] ?? null }));
    return done(
      [...replaced.map(remove), ...ops, ...planned.map(({ line, row }) => moveLine(line, row))],
      [
        ...replaced.map((id) => hold(id, { state: "suggested" })),
        ...holds,
        ...planned.map(({ line, row }) => ({
          ...lineRef(line),
          values: row && unchanged(row, ["planned_cents"]),
        })),
      ],
    );
  },
};

type Choice = "confirm" | "dismiss" | "end" | "dismiss-edit";

export interface DecideSchedule {
  decisions: {
    id: string;
    decision: Choice;
    endsOn?: string;
    reason?: DismissedEdit["reason"];
    value?: DismissedEdit["value"];
  }[];
  today: string;
}

export const decideScheduleArgs = {
  id: { kind: "id" },
  decision: { kind: "enum", values: ["confirm", "dismiss", "end", "dismiss-edit"] },
  endsOn: {
    kind: "date",
    optional: true,
    description: "With end. Default: today, or the first date if later",
  },
  reason: {
    kind: "enum",
    values: EDIT_REASONS,
    optional: true,
    description: "With dismiss-edit",
  },
  value: {
    kind: "any",
    optional: true,
    description: "With dismiss-edit. The offered cents, end date or payee name",
  },
} as const satisfies Args;

const decided = (
  entry: ScheduleEntry,
  { decision, endsOn, reason, value }: DecideSchedule["decisions"][number],
  today: string,
): ScheduleEntry => {
  if (decision === "dismiss-edit") {
    const edit = dismissedEdit(reason, value) as DismissedEdit;
    const same = (old: DismissedEdit) => old.reason === edit.reason && old.value === edit.value;
    const others = entry.dismissedEdits.filter((old) => !same(old));
    return { ...entry, dismissedEdits: [...others, edit] };
  }
  if (decision === "dismiss") return { ...entry, state: "dismissed" };
  if (decision === "confirm") return { ...entry, state: "confirmed", strength: null, endsOn: null };
  // Ending a suggestion is the owner's word on it, so sync must leave it alone.
  const state = entry.state === "suggested" ? "confirmed" : entry.state;
  // An entry never ends before its first date.
  const fallback = today > entry.anchor ? today : entry.anchor;
  return { ...entry, state, strength: null, endsOn: endsOn ?? fallback };
};

const fieldProblem = ({ decision, endsOn, reason, value }: DecideSchedule["decisions"][number]) => {
  if (endsOn !== undefined && decision !== "end")
    return "endsOn is only allowed with the end decision";
  if (decision === "dismiss-edit")
    return dismissedEdit(reason, value)
      ? null
      : "dismiss-edit needs a reason, and a value that suits it";
  return reason === undefined && value === undefined
    ? null
    : "reason and value are only allowed with the dismiss-edit decision";
};

export const decideScheduleEntry: Command<DecideSchedule> = {
  name: "decide_schedule_entry",
  object: "decision",
  destructive: false,
  parse(raw) {
    const parsed = validateArgs<DecideSchedule>(
      { decisions: listArg(decideScheduleArgs), today: { kind: "date" } },
      raw,
    );
    if (!parsed.ok) return parsed;
    const { decisions } = parsed.value;
    const problem =
      listProblem(
        "decisions",
        decisions.map((d) => d.id),
      ) ?? decisions.map(fieldProblem).find(Boolean);
    return problem ? { ok: false, error: problem } : parsed;
  },
  reads: ({ decisions }) => decisions.map((d) => ref(d.id)),
  accounts: accountsOfRows,
  plan(rows, { decisions, today }, now) {
    const ops: Op[] = [];
    const holds: Held[] = [];
    for (const [i, decision] of decisions.entries()) {
      const row = rows[i];
      if (!row) return unknown(decision.id);
      const entry = scheduleEntryOf(row);
      if (decision.endsOn !== undefined && decision.endsOn < entry.anchor)
        return refused("invalid_input", "endsOn cannot be before anchor");
      if (decision.reason === "amount" && Number(decision.value) * entry.amountCents < 0)
        return refused("invalid_input", "value must have the same sign as the entry's amount");
      ops.push(change(row, decided(entry, decision, today), now));
      const read = {
        "dismiss-edit": ["dismissed_edits_json"],
        end: ["anchor"],
        confirm: [],
        dismiss: [],
      }[decision.decision];
      holds.push(hold(decision.id, unchanged(row, read)));
    }
    return done(ops, holds);
  },
};

export interface DeleteSchedule {
  ids: string[];
}

export const deleteScheduleArgs = {
  ids: { kind: "list", of: { kind: "id" }, maxItems: 100 },
} as const satisfies Args;

export const deleteScheduleEntry: Command<DeleteSchedule> = {
  name: "delete_schedule_entry",
  object: "decision",
  destructive: true,
  parse(raw) {
    const parsed = validateArgs<DeleteSchedule>(deleteScheduleArgs, raw);
    if (!parsed.ok) return parsed;
    const problem = listProblem("ids", parsed.value.ids);
    return problem ? { ok: false, error: problem } : parsed;
  },
  reads: ({ ids }) => ids.map(ref),
  accounts: accountsOfRows,
  plan(rows, { ids }) {
    const missing = ids.find((_, i) => !rows[i]);
    return missing === undefined
      ? done(
          ids.map(remove),
          ids.map((id) => hold(id)),
        )
      : unknown(missing);
  },
};
