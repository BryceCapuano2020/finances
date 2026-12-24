import {
  AgentError,
  addDays,
  beforeNextPaycheck,
  type DateRange,
  entryStatuses,
  type IsoDate,
  monthEnd,
  monthOf,
  rangeProblem,
  type ScheduleEntry,
  type ScheduleRow,
  arg as s,
  scheduleView,
  settlingRows,
  yearlyEntryCents,
} from "@finances/core";
import { loadHistory, loadSnapshot } from "./load.ts";
import { CURRENCY, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const OPEN_RANGE_DAYS = 400;
const HISTORY_DAYS = 730;

const kind = s.oneOf(["paycheck", "bill", "subscription"]);
const state = s.oneOf(["suggested", "confirmed", "dismissed"]);
const status = s.oneOf(["paid", "part-paid", "due", "late"]);
const entryStatus = s.oneOf(["paid", "part-paid", "due", "late", "ended"]);

const entryRow = s.obj({
  id: s.str(),
  kind,
  name: s.str(),
  payees: s.arr(s.str()),
  category_id: s.nullable(s.str()),
  account_id: s.nullable(s.str()),
  amount_cents: s.cents(),
  amount_varies: s.bool(),
  amount_from: s.nullable(s.date()),
  cadence: s.json(),
  anchor: s.date(),
  counts_from: s.nullable(s.date()),
  ends_on: s.nullable(s.date()),
  state,
  strength: s.nullable(s.oneOf(["strong", "weak"])),
  dismissed_edits: s.arr(s.json()),
  next_due: s.nullable(s.date()),
  status: s.nullable(entryStatus),
  problem: s.nullable(s.obj({ type: s.oneOf(["quiet", "once"]), date: s.date() })),
  range: s.nullable(s.obj({ low_cents: s.cents(), high_cents: s.cents() })),
  yearly_cents: s.cents(),
  suggested: s.bool(),
});

const dueRow = s.obj({
  entry_id: s.str(),
  name: s.str(),
  due_on: s.date(),
  expected_cents: s.cents(),
  paid_cents: s.cents(),
  status,
  suggested: s.bool(),
});

const editRow = s.obj({
  entry_id: s.str(),
  reason: s.oneOf(["amount", "ended", "payee"]),
  amount_cents: s.opt(s.cents()),
  since: s.opt(s.date()),
  ends_on: s.opt(s.date()),
  payee: s.opt(s.str()),
});

type EntryStatus = Exclude<ScheduleRow["status"], "ended">;

const rowNotes = (row?: ScheduleRow) => ({
  problem: row?.problem ?? null,
  range: row?.range ? { low_cents: row.range.lowCents, high_cents: row.range.highCents } : null,
});

const asShown = (
  row: ScheduleRow | undefined,
  found: { next_due: IsoDate | null; status: EntryStatus },
) => {
  if (row?.status === "ended") return { next_due: null, status: "ended" as const };
  return row?.problem ? { next_due: null, status: null } : found;
};

const rangeOf = (from?: IsoDate, to?: IsoDate): DateRange | undefined => {
  if (!from && !to) return undefined;
  const range = {
    from: from ?? addDays(to as IsoDate, -OPEN_RANGE_DAYS),
    to: to ?? addDays(from as IsoDate, OPEN_RANGE_DAYS),
  };
  const problem = rangeProblem(range);
  if (problem)
    throw new AgentError({
      code: "invalid_input",
      message: problem,
      fix: "Pass a shorter range of real dates",
    });
  return range;
};

export const getSchedule = readTool({
  name: "get_schedule",
  title: "Bills, paychecks and subscriptions",
  description: `Stored bills, paychecks, subscriptions with next date, status, yearly cost, offered edits and what is due before the next paycheck. Negative amounts are money out. When suggested is true, say the figures are not confirmed. Accept an offered edit with save_schedule_entry (payee: add_payees), an end with decide_schedule_entry, or dismiss-edit it. ${THIRD_PARTY_TEXT}`,
  input: s.obj({
    kind: s.opt(kind),
    state: s.opt(state),
    from: s.describe(s.opt(s.date()), "Only entries with a due date from this day."),
    to: s.describe(s.opt(s.date()), "Only entries with a due date up to this day."),
  }),
  output: s.obj({
    currency: s.str(),
    entries: s.arr(entryRow),
    edits: s.arr(editRow),
    before_next_paycheck: s.obj({
      paycheck: s.nullable(dueRow),
      unpaid: s.arr(dueRow),
      total_cents: s.cents(),
    }),
  }),
  async run(input, ctx) {
    const range = rangeOf(input.from, input.to);
    const history = addDays(ctx.today, -HISTORY_DAYS);
    const snapshot = await (range ? loadHistory(ctx) : loadSnapshot(ctx, history));
    const entries = (await ctx.ledger.scheduleEntries()).filter(
      (e) => e.accountId === null || ctx.allows(e.accountId),
    );
    const byId = new Map(entries.map((e) => [e.id, e]));
    const suggested = (e: ScheduleEntry) => e.state === "suggested";
    const statuses = entryStatuses(entries, settlingRows(snapshot), ctx.today, range);
    const listed = entries.flatMap((e) => {
      const found = statuses.get(e.id);
      const wanted =
        (!input.kind || e.kind === input.kind) && (!input.state || e.state === input.state);
      return found && wanted ? [{ entry: e, ...found }] : [];
    });
    const shown = new Set(listed.map((l) => l.entry.id));
    const month = monthOf(ctx.today);
    const screenFrom = range && range.from < history ? range.from : history;
    const view = scheduleView(
      entries,
      settlingRows(snapshot).filter((t) => t.date >= screenFrom),
      { from: `${month}-01`, to: monthEnd(month) },
      ctx.today,
      snapshot.categories,
    );
    const screen = view.rows;
    const onScreen = new Map(
      [...screen.paychecks, ...screen.bills, ...screen.subscriptions].map((r) => [r.entry.id, r]),
    );
    const before = beforeNextPaycheck(entries, settlingRows(snapshot), ctx.today);
    const due = (d: (typeof before.unpaid)[number]) => {
      const entry = byId.get(d.entryId) as ScheduleEntry;
      return {
        entry_id: d.entryId,
        name: entry.name,
        due_on: d.dueOn,
        expected_cents: d.expectedCents,
        paid_cents: d.paidCents,
        status: d.status,
        suggested: suggested(entry),
      };
    };
    return {
      currency: CURRENCY,
      entries: listed.map(({ entry: e, nextDue, status }) => ({
        ...rowNotes(onScreen.get(e.id)),
        ...asShown(onScreen.get(e.id), { next_due: nextDue, status }),
        id: e.id,
        kind: e.kind,
        name: e.name,
        payees: e.payees,
        category_id: e.categoryId,
        account_id: e.accountId,
        amount_cents: e.amountCents,
        amount_varies: e.amountVaries,
        amount_from: e.amountFrom,
        cadence: { ...e.cadence },
        anchor: e.anchor,
        counts_from: e.countsFrom ?? null,
        ends_on: e.endsOn,
        state: e.state,
        strength: e.strength,
        dismissed_edits: e.dismissedEdits.map((edit) => ({ ...edit })),
        yearly_cents: yearlyEntryCents(e, ctx.today),
        suggested: suggested(e),
      })),
      edits: view.edits
        .filter((edit) => shown.has(edit.entryId))
        .map((edit) => ({
          entry_id: edit.entryId,
          reason: edit.reason,
          ...(edit.reason === "amount"
            ? { amount_cents: edit.amountCents, since: edit.since }
            : {}),
          ...(edit.reason === "ended" ? { ends_on: edit.endsOn } : {}),
          ...(edit.reason === "payee" ? { payee: edit.payee } : {}),
        })),
      before_next_paycheck: {
        paycheck: before.paycheck ? due(before.paycheck) : null,
        unpaid: before.unpaid.map(due),
        total_cents: before.totalCents,
      },
    };
  },
});
