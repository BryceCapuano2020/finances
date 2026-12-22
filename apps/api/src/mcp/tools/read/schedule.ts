import {
  AgentError,
  addDays,
  beforeNextPaycheck,
  type DateRange,
  entryStatuses,
  type IsoDate,
  proposeEdits,
  rangeProblem,
  type ScheduleEntry,
  arg as s,
  yearlyEntryCents,
} from "@finances/core";
import { loadSnapshot } from "./load.ts";
import { CURRENCY, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const OPEN_RANGE_DAYS = 400;

const kind = s.oneOf(["paycheck", "bill", "subscription"]);
const state = s.oneOf(["suggested", "confirmed", "dismissed"]);
const status = s.oneOf(["paid", "part-paid", "due", "late"]);

const entryRow = s.obj({
  id: s.str(),
  kind,
  name: s.str(),
  payees: s.arr(s.str()),
  category_id: s.nullable(s.str()),
  account_id: s.nullable(s.str()),
  amount_cents: s.cents(),
  amount_varies: s.bool(),
  cadence: s.json(),
  anchor: s.date(),
  ends_on: s.nullable(s.date()),
  state,
  strength: s.nullable(s.oneOf(["strong", "weak"])),
  dismissed_edits: s.arr(s.json()),
  next_due: s.nullable(s.date()),
  status: s.nullable(status),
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
  description: `The stored list of bills, paychecks and subscriptions: how often, next date, status, yearly cost, offered edits, and what is still due before the next paycheck. Negative amounts are money out. Filter by kind, state or dates when the list is large. suggested true means the owner has not confirmed the entry, so say its figures are suggested and not confirmed. Accept an offered edit with save_schedule_entry, or an end with decide_schedule_entry. Turn one down with decide_schedule_entry and dismiss-edit. ${THIRD_PARTY_TEXT}`,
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
    const snapshot = await loadSnapshot(ctx);
    const entries = (await ctx.ledger.scheduleEntries()).filter(
      (e) => e.accountId === null || ctx.allows(e.accountId),
    );
    const byId = new Map(entries.map((e) => [e.id, e]));
    const suggested = (e: ScheduleEntry) => e.state === "suggested";
    const range = rangeOf(input.from, input.to);
    const statuses = entryStatuses(entries, snapshot.transactions, ctx.today, range);
    const listed = entries.flatMap((e) => {
      const found = statuses.get(e.id);
      const wanted =
        (!input.kind || e.kind === input.kind) && (!input.state || e.state === input.state);
      return found && wanted ? [{ entry: e, ...found }] : [];
    });
    const shown = new Set(listed.map((l) => l.entry.id));
    const before = beforeNextPaycheck(entries, snapshot.transactions, ctx.today);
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
        id: e.id,
        kind: e.kind,
        name: e.name,
        payees: e.payees,
        category_id: e.categoryId,
        account_id: e.accountId,
        amount_cents: e.amountCents,
        amount_varies: e.amountVaries,
        cadence: { ...e.cadence },
        anchor: e.anchor,
        ends_on: e.endsOn,
        state: e.state,
        strength: e.strength,
        dismissed_edits: e.dismissedEdits.map((edit) => ({ ...edit })),
        next_due: nextDue,
        status,
        yearly_cents: yearlyEntryCents(e),
        suggested: suggested(e),
      })),
      edits: proposeEdits(entries, snapshot.transactions, ctx.today)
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
