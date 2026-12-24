import {
  addDays,
  cadenceChoices,
  type IsoDate,
  lacksRowsSince,
  monthEnd,
  monthOf,
  type ScheduleEntry,
  type ScheduleRow,
  type ScheduleRows,
  type Snapshot,
  scheduleView,
} from "@finances/core";
import { type IconKey, iconFor } from "./category-icon.ts";
import { sortCategories } from "./category-order.ts";
import { type Params, prepare, text, type View, type ViewContext } from "./context.ts";
import { longerRows } from "./longer-rows.ts";
import { type Draft, draftOf, rebased } from "./schedule-draft.ts";
import { amountText, cadenceText, dateText, editText, problemText } from "./schedule-text.ts";

export type ScheduleTone = "in" | "caution" | "accent" | "muted" | null;

export interface ScheduleOffer {
  reason: "amount" | "ended" | "payee";
  text: string;
}

export interface ScheduleLine {
  id: string;
  title: string;
  icon: IconKey;
  sub: string;
  caution: boolean;
  amount: { text: string; tone: ScheduleTone };
  date: string;
  status: { text: string; tone: ScheduleTone } | null;
  canConfirm: boolean;
  needsCadence: boolean;
  canEnd: boolean;
  offers: ScheduleOffer[];
}

export interface ScheduleListView {
  title: string;
  empty: string | null;
  confirmAll: { label: string; ids: string[] } | null;
  groups: { key: string; label: string; rows: ScheduleLine[] }[];
  longer: { from: IsoDate } | null;
}

const GROUPS = [
  ["paychecks", "Paychecks"],
  ["bills", "Bills"],
  ["subscriptions", "Subscriptions"],
] as const;

const STATUS: Record<NonNullable<ScheduleRow["status"]>, [string, ScheduleTone]> = {
  paid: ["Paid", "in"],
  "part-paid": ["Part paid", "caution"],
  due: ["Due", null],
  late: ["Late", "caution"],
  ended: ["Ended", null],
};

const statusOf = ({ entry, status, problem }: ScheduleRow): [string, ScheduleTone] | null => {
  if (status === "ended") return STATUS.ended;
  if (status === "late" && !problem) return STATUS.late;
  if (entry.state === "suggested") return ["Suggested", "accent"];
  if (problem || !status) return null;
  return entry.kind === "paycheck" && status === "paid" ? ["Received", "in"] : STATUS[status];
};

export const scheduleRowsOf = (snapshot: Snapshot, today: IsoDate): ScheduleRows => {
  const month = monthOf(today);
  return scheduleView(
    snapshot.schedule ?? [],
    snapshot.transactions,
    { from: `${month}-01`, to: monthEnd(month) },
    today,
    snapshot.categories,
  ).rows;
};

export const scheduleRow = (
  snapshot: Snapshot,
  today: IsoDate,
  id: string | null,
): ScheduleRow | null => {
  if (id === null) return null;
  const rows = scheduleRowsOf(snapshot, today);
  return GROUPS.flatMap(([key]) => rows[key]).find((r) => r.entry.id === id) ?? null;
};

const HISTORY_DAYS = 730;

const withHistory = (context: ViewContext, params: Params) => {
  const view = prepare(context, params);
  const from = addDays(view.today, -HISTORY_DAYS);
  return longerRows(view, params, lacksRowsSince(view.snapshot, from), from);
};

export const schedule: View = (context, params = {}) => {
  const read = withHistory(context, params);
  const { snapshot, today, money } = read.view;
  const short = read.loading || read.failed;
  const rows = scheduleRowsOf(snapshot, today);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const iconOf = ({ categoryId }: ScheduleEntry, title: string): IconKey => {
    const category = categories.get(categoryId ?? "");
    return iconFor(snapshot.categories, category?.name ?? title, category?.group ?? "");
  };
  const line = (row: ScheduleRow): ScheduleLine => {
    const { entry, title } = row;
    const edits = short ? [] : row.edits;
    const problem = short ? null : problemText(row, today);
    const status = statusOf(row);
    return {
      id: entry.id,
      title,
      icon: iconOf(entry, title),
      sub: problem ?? cadenceText(money, row, today),
      caution: problem !== null,
      amount: { text: amountText(money, row), tone: entry.amountCents > 0 ? "in" : null },
      date: dateText(row, today),
      status: status && { text: status[0], tone: status[1] },
      canConfirm: entry.state === "suggested" && row.status !== "ended",
      needsCadence: entry.cadence.every === "unknown",
      canEnd: !short && row.problem?.type === "quiet",
      offers: edits.map((edit) => ({ reason: edit.reason, text: editText(money, edit, today) })),
    };
  };
  const groups = GROUPS.filter(([key]) => rows[key].length > 0).map(([key, label]) => ({
    key,
    label,
    rows: rows[key].map(line),
  }));
  const list: ScheduleListView = {
    title: "Bills and paychecks",
    empty: groups.length ? null : "No bills or paychecks",
    confirmAll:
      rows.confirmIds.length > 1
        ? { label: `Confirm all ${rows.confirmIds.length}`, ids: rows.confirmIds }
        : null,
    groups,
    longer: read.wanted,
  };
  return list;
};

const KINDS = [
  { value: "paycheck", label: "Paycheck" },
  { value: "bill", label: "Bill" },
  { value: "subscription", label: "Subscription" },
];

const DAYS = [
  ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
  { value: "last", label: "Last" },
];

const NONE = { value: "", label: "None" };

type FormDraft = Omit<Draft, "second" | "accountId" | "categoryId"> & {
  second: string;
  accountId: string;
  categoryId: string;
};

const kept = ({ base, draft }: Params, fresh: FormDraft): FormDraft =>
  base && draft
    ? (rebased(base as Draft, draft as Draft, fresh as unknown as Draft) as unknown as FormDraft)
    : fresh;

export const scheduleForm = (context: ViewContext, params: Params = {}) => {
  const { snapshot, accounts: all, today } = withHistory(context, params).view;
  const row = scheduleRow(snapshot, today, text(params, "id"));
  const draft = draftOf(row, today);
  const fields: FormDraft = {
    ...draft,
    second: String(draft.second),
    accountId: draft.accountId ?? "",
    categoryId: draft.categoryId ?? "",
  };
  const edited = kept(params, fields);
  const accounts = all.filter((a) => !a.hidden || a.id === edited.accountId);
  return {
    id: row?.entry.id ?? null,
    title: row ? "Edit" : "Add",
    today,
    base: fields,
    draft: edited,
    kinds: KINDS,
    choices: cadenceChoices.map((c) => ({ value: c, label: c })),
    days: DAYS,
    accounts: [NONE, ...accounts.map((a) => ({ value: a.id, label: a.name }))],
    categories: [
      NONE,
      ...sortCategories(snapshot.categories)
        .filter((c) => !c.disabled)
        .map((c) => ({ value: c.id, label: c.name })),
    ],
    canDismiss: row?.entry.state === "suggested",
    canEnd: row !== null && row.status !== "ended",
    canDelete: row !== null,
  };
};

export const scheduleDraft: View = (context, params) => scheduleForm(context, params);
