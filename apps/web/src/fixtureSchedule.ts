import {
  addedCountsFrom,
  type BudgetLine,
  billAmountEdit,
  type Snapshot as CoreSnapshot,
  DEMO_TODAY,
  decided,
  monthEnd,
  monthOf,
  pairedIds,
  replaces,
  type ScheduleEntry,
  scheduleView,
  withFields,
} from "@finances/core";
import type { ScheduleClient } from "./lib/scheduleClient.ts";

export type Commit = (change: (s: CoreSnapshot) => CoreSnapshot) => Promise<void>;

interface Before {
  entries: [string, ScheduleEntry | undefined][];
  budget: BudgetLine[] | null;
}

const undos = new Map<string, Before>();

const lineKey = (l: BudgetLine) => `${l.month}|${l.categoryId}`;

const restored = (entries: ScheduleEntry[], before: Before["entries"]) => {
  const was = new Map(before);
  const kept = entries.flatMap((e) => (was.has(e.id) ? (was.get(e.id) ?? []) : e));
  const gone = before.flatMap(([id, e]) => (e && !entries.some((now) => now.id === id) ? e : []));
  return [...kept, ...gone];
};

export const demoSchedule = (snapshot: CoreSnapshot, commit: Commit): ScheduleClient => {
  let latest = snapshot;
  const keep = (change: (s: CoreSnapshot) => CoreSnapshot) =>
    commit((s) => {
      latest = change(s);
      return latest;
    });

  const write = async (
    change: (entries: ScheduleEntry[]) => ScheduleEntry[],
    moved: (s: CoreSnapshot) => BudgetLine[] = () => [],
  ) => {
    const changeId = `demo-schedule-${crypto.randomUUID()}`;
    await keep((s) => {
      const was = s.schedule ?? [];
      const schedule = change(was);
      const ids = new Set([...was, ...schedule].map((e) => e.id));
      const find = (list: ScheduleEntry[], id: string) => list.find((e) => e.id === id);
      const lines = moved(s);
      undos.set(changeId, {
        entries: [...ids]
          .filter((id) => find(was, id) !== find(schedule, id))
          .map((id) => [id, find(was, id)]),
        budget: lines.length ? s.budget : null,
      });
      const keys = new Set(lines.map(lineKey));
      const budget = lines.length
        ? [...s.budget.filter((l) => !keys.has(lineKey(l))), ...lines]
        : s.budget;
      return { ...s, schedule, budget };
    });
    return changeId;
  };

  return {
    async load() {
      const month = monthOf(DEMO_TODAY);
      return scheduleView(
        latest.schedule ?? [],
        latest.transactions,
        { from: `${month}-01`, to: monthEnd(month) },
        DEMO_TODAY,
        latest.categories,
        pairedIds(latest),
      );
    },
    add(fields) {
      const id = `manual:${crypto.randomUUID()}`;
      const typed = withFields(undefined, id, fields, DEMO_TODAY);
      return write((entries) => {
        const countsFrom = addedCountsFrom(typed, entries, latest.transactions, DEMO_TODAY);
        const added = { ...typed, countsFrom };
        return [...entries.filter((e) => !replaces([added], e)), added];
      });
    },
    edit(id, fields) {
      const { amountCents } = fields;
      return write(
        (entries) => entries.map((e) => (e.id === id ? withFields(e, id, fields, DEMO_TODAY) : e)),
        (s) =>
          amountCents === undefined
            ? []
            : (billAmountEdit(s, id, amountCents, monthOf(DEMO_TODAY), DEMO_TODAY)?.lines ?? []),
      );
    },
    decide: (decisions) =>
      write((entries) =>
        entries.map((e) => {
          const decision = decisions.find((d) => d.id === e.id);
          return decision ? decided(e, decision, DEMO_TODAY) : e;
        }),
      ),
    remove: (id) => write((entries) => entries.filter((e) => e.id !== id)),
    async undo(changeId) {
      const before = undos.get(changeId);
      undos.delete(changeId);
      if (!before) return [];
      await keep((s) => ({
        ...s,
        schedule: restored(s.schedule ?? [], before.entries),
        budget: before.budget ?? s.budget,
      }));
      return [];
    },
  };
};
