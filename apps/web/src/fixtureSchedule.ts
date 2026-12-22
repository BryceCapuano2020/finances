import {
  type ChangeRecord,
  type Command,
  DEMO_TODAY,
  decideScheduleEntry,
  deleteScheduleEntry,
  monthEnd,
  monthOf,
  type ScheduleEntry,
  saveScheduleEntry,
  scheduleEntryOf,
  scheduleRecord,
  scheduleView,
  type Transaction,
} from "@finances/core";
import { getJson } from "./api.ts";
import type { ScheduleClient } from "./lib/scheduleClient.ts";

export interface ScheduleSeed {
  entries: ScheduleEntry[];
  history: Transaction[];
}

const TABLE = "schedule_entries";
type Rows = Map<string, ChangeRecord>;

const idsIn = (rows: Rows) => [...rows.keys()];

const createStore = ({ entries, history }: ScheduleSeed) => {
  const rows: Rows = new Map(entries.map((e) => [e.id, scheduleRecord(e, DEMO_TODAY)]));
  const undos = new Map<string, [string, ChangeRecord | undefined][]>();
  let added = 0;
  let changes = 0;

  const run = async <I>(command: Command<I>, input: unknown): Promise<string> => {
    const parsed = command.parse(input);
    if (!parsed.ok) throw new Error(parsed.error);
    const found = command
      .reads(parsed.value)
      .map((ref) =>
        ref.table === TABLE ? (rows.get(String(ref.key.id)) ?? null) : { id: ref.key.id },
      );
    const outcome = command.plan(found as ChangeRecord[], parsed.value, DEMO_TODAY);
    if (!outcome.ok) throw new Error(outcome.message);
    changes += 1;
    const changeId = `demo-schedule-${changes}`;
    const before: [string, ChangeRecord | undefined][] = [];
    for (const op of outcome.plan.ops) {
      if (op.kind !== "upsert" && op.kind !== "update" && op.kind !== "delete") continue;
      const id = String(op.key.id);
      before.push([id, rows.get(id)]);
      if (op.kind === "delete") rows.delete(id);
      else {
        const kept = op.kind === "update" ? rows.get(id) : undefined;
        rows.set(id, { ...kept, id, ...op.values } as ChangeRecord);
      }
    }
    undos.set(changeId, before);
    return changeId;
  };

  const client = (transactions: () => Transaction[]): ScheduleClient => ({
    async load() {
      const thisMonth = monthOf(DEMO_TODAY);
      return scheduleView(
        [...rows.values()].map(scheduleEntryOf),
        [...transactions(), ...history],
        { from: `${thisMonth}-01`, to: monthEnd(thisMonth) },
        DEMO_TODAY,
      );
    },
    add(entry) {
      added += 1;
      return run(saveScheduleEntry, {
        entries: [{ ...entry, id: `manual:added-${added}`, create: true }],
        suggestionIds: idsIn(rows).filter((id) => rows.get(id)?.state === "suggested"),
        today: DEMO_TODAY,
      });
    },
    edit: (id, fields) =>
      run(saveScheduleEntry, {
        entries: [{ ...fields, id, create: false }],
        today: DEMO_TODAY,
      }),
    decide: (decisions) => run(decideScheduleEntry, { decisions, today: DEMO_TODAY }),
    remove: (id) => run(deleteScheduleEntry, { ids: [id] }),
    async undo(changeId) {
      for (const [id, row] of undos.get(changeId)?.reverse() ?? []) {
        if (row) rows.set(id, row);
        else rows.delete(id);
      }
      undos.delete(changeId);
      return [];
    },
  });

  return { client };
};

let store: Promise<ReturnType<typeof createStore>> | null = null;

export const demoSchedule = async (transactions: () => Transaction[]): Promise<ScheduleClient> => {
  store ??= getJson<ScheduleSeed>("/demo-schedule.json").then(createStore, (error) => {
    store = null;
    throw error;
  });
  return (await store).client(transactions);
};

export const scheduleStore = (seed: ScheduleSeed, transactions: Transaction[]) =>
  createStore(seed).client(() => transactions);
