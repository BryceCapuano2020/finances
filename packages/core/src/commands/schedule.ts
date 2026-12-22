import type { ChangeRecord } from "../changes/types.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { type DismissedEdit, normalizePayee, type ScheduleEntry } from "../schedule/index.ts";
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
import { type Command, type Op, type Planned, type RowRef, refused } from "./types.ts";

const TABLE = "schedule_entries";
const REQUIRED = ["kind", "name", "amountCents", "cadence", "anchor"] as const;

type Row = ChangeRecord | null;

const ref = (id: string): RowRef => ({ table: TABLE, key: { id } });

const save = (entry: ScheduleEntry, now: string): Op => {
  const { id, ...values } = scheduleRecord(entry, now);
  return { kind: "upsert", table: TABLE, key: { id: id as string }, values };
};

const remove = (id: string): Op => ({ kind: "delete", table: TABLE, key: { id } });

const done = (ops: Op[]): Planned => ({ ok: true, plan: { ops } });

const unknown = (id: string) => refused("not_found", `no schedule entry ${id}`);

const present = (ids: (string | null | undefined)[]) => [
  ...new Set(ids.filter((id): id is string => typeof id === "string")),
];

const accountsOfRows = (rows: Row[]) => present(rows.map((r) => r?.account_id as string | null));

type SaveItem = ScheduleInput & { id: string; create: boolean };

export interface SaveSchedule {
  entries: SaveItem[];
  /** Suggestions that an added entry may replace. */
  suggestionIds?: string[];
}

const saveArgs: Args = {
  entries: listArg({ id: { kind: "id" }, create: { kind: "boolean" }, ...scheduleInputArgs }),
  suggestionIds: { kind: "refs", optional: true },
};

const linked = (entries: SaveItem[]) => ({
  categories: present(entries.map((e) => e.categoryId)),
  accounts: present(entries.map((e) => e.accountId)),
});

const defined = (input: object) =>
  Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));

/** The entry one item leaves behind, or why it cannot. */
const merged = (item: SaveItem, row: Row): { entry: ScheduleEntry } | { problem: Planned } => {
  const { id, create, ...input } = item;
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
  next.payees = [
    ...new Set((input.payees ?? (create ? [next.name] : next.payees)).map((p) => p.trim())),
  ];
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
  return added.some(
    (e) => e.kind === other.kind && e.payees.some((p) => payees.has(normalizePayee(p))),
  );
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
          const found = inputProblem(e as Record<string, unknown>);
          return found && `entries[${i}].${found}`;
        })
        .find(Boolean);
    return problem ? { ok: false, error: problem } : parsed;
  },
  reads: ({ entries, suggestionIds = [] }) => {
    const { categories, accounts } = linked(entries);
    return [
      ...entries.map((e) => ref(e.id)),
      ...suggestionIds.map(ref),
      ...categories.map((id) => ({ table: "categories", key: { id } })),
      ...accounts.map((id) => ({ table: "accounts", key: { id } })),
    ];
  },
  accounts(rows, { entries, suggestionIds = [] }) {
    const current = rows.slice(0, entries.length);
    const added = entries.flatMap((item, i) => {
      const result = item.create ? merged(item, rows[i] ?? null) : null;
      return result && "entry" in result ? [result.entry] : [];
    });
    const suggestions = rows.slice(entries.length, entries.length + suggestionIds.length);
    return present([
      ...accountsOfRows([...current, ...suggestions.filter((r) => replaces(added, r))]),
      ...entries.map((e) => e.accountId),
    ]);
  },
  plan(rows, { entries, suggestionIds = [] }, now) {
    const { categories, accounts } = linked(entries);
    const at = entries.length + suggestionIds.length;
    if (categories.some((_, i) => !rows[at + i]))
      return refused("invalid_input", "categoryId names no category");
    if (accounts.some((_, i) => !rows[at + categories.length + i]))
      return refused("invalid_input", "accountId names no account");
    const saved: ScheduleEntry[] = [];
    for (const [i, item] of entries.entries()) {
      const result = merged(item, rows[i] ?? null);
      if ("problem" in result) return result.problem;
      saved.push(result.entry);
    }
    const added = saved.filter((_, i) => entries[i]?.create);
    const named = new Set(entries.map((e) => e.id));
    const replaced = suggestionIds.filter(
      (id, i) => !named.has(id) && replaces(added, rows[entries.length + i] ?? null),
    );
    return done([...replaced.map(remove), ...saved.map((e) => save(e, now))]);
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
    description: "Only with end. Defaults to the later of today and the first date",
  },
  reason: {
    kind: "enum",
    values: EDIT_REASONS,
    optional: true,
    description: "Only with dismiss-edit, from the offered edit",
  },
  value: {
    kind: "any",
    optional: true,
    description:
      "Only with dismiss-edit. The offered amount in cents, end date or payee name, to match reason",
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
    for (const [i, decision] of decisions.entries()) {
      const row = rows[i];
      if (!row) return unknown(decision.id);
      const entry = scheduleEntryOf(row);
      if (decision.endsOn !== undefined && decision.endsOn < entry.anchor)
        return refused("invalid_input", "endsOn cannot be before anchor");
      ops.push(save(decided(entry, decision, today), now));
    }
    return done(ops);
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
    return missing === undefined ? done(ids.map(remove)) : unknown(missing);
  },
};
