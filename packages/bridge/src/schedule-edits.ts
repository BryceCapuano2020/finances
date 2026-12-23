import {
  addedCountsFrom,
  type BudgetLine,
  billAmountEdit,
  changePlanLines,
  type Decision,
  decided,
  monthOf,
  type ProposedEdit,
  replaces,
  type ScheduleEdit,
  type ScheduleEntry,
  type Snapshot,
  withFields,
} from "@finances/core";
import { scheduleRow } from "@finances/views/schedule";
import { type Draft, inputOf } from "@finances/views/schedule-draft";
import { endedText } from "@finances/views/schedule-text";
import { type Change, type Reply, type Request, request } from "./change.ts";
import type { Making } from "./edits.ts";
import { flag, type Input, object, text } from "./input.ts";
import type { World } from "./world.ts";

type Update = (s: Snapshot) => Snapshot;

interface Added extends Reply {
  ids?: string[];
}

const pathOf = (id: string) => `api/schedule/${encodeURIComponent(id)}`;

const lineKey = (l: BudgetLine) => `${l.month}|${l.categoryId}`;

const differing = <T>(before: T[], after: T[], keyOf: (value: T) => string) => {
  const was = new Map(before.map((v) => [keyOf(v), v]));
  const now = new Map(after.map((v) => [keyOf(v), v]));
  return [...new Set([...was.keys(), ...now.keys()])]
    .filter((key) => was.get(key) !== now.get(key))
    .map((key) => [key, was.get(key)] as const);
};

const restored = <T>(
  list: T[],
  before: (readonly [string, T | undefined])[],
  keyOf: (value: T) => string,
): T[] => {
  const was = new Map(before);
  const kept = list.flatMap((v) => (was.has(keyOf(v)) ? (was.get(keyOf(v)) ?? []) : v));
  const present = new Set(list.map(keyOf));
  const gone = before.flatMap(([key, v]) => (v && !present.has(key) ? v : []));
  return [...kept, ...gone];
};

const idOf = (e: ScheduleEntry) => e.id;

const scheduleWrite = (
  world: World,
  label: string | null,
  update: Update,
  requests: Request[],
): Change => {
  const after = update(world.snapshot);
  const entries = differing(world.snapshot.schedule ?? [], after.schedule ?? [], idOf);
  const lines = differing(world.snapshot.budget, after.budget, lineKey);
  return {
    label,
    apply: update,
    requests,
    reread: true,
    undo: ([reply]) => {
      const added = (reply as Added | undefined)?.ids ?? [];
      const before = [...entries, ...added.map((id) => [id, undefined] as const)];
      return {
        label: null,
        apply: (s) => ({
          ...s,
          schedule: restored(s.schedule ?? [], before, idOf),
          budget: lines.length ? restored(s.budget, lines, lineKey) : s.budget,
        }),
        requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
        reread: true,
      };
    },
  };
};

const nothing = (): Change => ({ label: null, apply: (s) => s, requests: [] });

const rowOf = ({ world, today }: Making, id: string) => {
  const row = scheduleRow(world.snapshot, today, id);
  if (!row) throw new Error("Entry not found");
  return row;
};

const draftIn = (input: Input): Draft => {
  const draft = object(input, "draft");
  return {
    ...(draft as unknown as Draft),
    second: draft.second === "last" ? "last" : Number(draft.second),
    accountId: (draft.accountId as string) || null,
    categoryId: (draft.categoryId as string) || null,
  };
};

const added = (making: Making, fields: ScheduleEdit): Change => {
  const { world, today, localId } = making;
  const adding =
    (id: string): Update =>
    (s) => {
      const entries = (s.schedule ?? []).filter((e) => e.id !== id);
      const typed = withFields(undefined, id, fields, today);
      const countsFrom = addedCountsFrom(typed, entries, s.transactions, today);
      const next = { ...typed, countsFrom };
      return { ...s, schedule: [...entries.filter((e) => !replaces([next], e)), next] };
    };
  const change = scheduleWrite(world, `Added ${fields.name}`, adding(localId), [
    request("POST", "api/schedule", { entries: [fields] }),
  ]);
  return { ...change, settle: ([reply]) => adding((reply as Added)?.ids?.[0] ?? localId) };
};

const edited = (
  { world, today }: Making,
  id: string,
  fields: ScheduleEdit,
  label: string,
): Change => {
  const { amountCents } = fields;
  const month = monthOf(today);
  const update: Update = (s) => {
    const moved =
      amountCents === undefined
        ? []
        : (billAmountEdit(s, id, amountCents, month, today)?.lines ?? []);
    return {
      ...s,
      schedule: (s.schedule ?? []).map((e) => (e.id === id ? withFields(e, id, fields, today) : e)),
      budget: moved.length ? changePlanLines(s.budget, moved, month) : s.budget,
    };
  };
  const body = amountCents === undefined ? fields : { ...fields, planMonth: month };
  return scheduleWrite(world, label, update, [request("PATCH", pathOf(id), body)]);
};

const deciding = ({ world, today }: Making, decisions: Decision[], label: string): Change => {
  const update: Update = (s) => ({
    ...s,
    schedule: (s.schedule ?? []).map((e) => {
      const decision = decisions.find((d) => d.id === e.id);
      return decision ? decided(e, decision, today) : e;
    }),
  });
  return scheduleWrite(world, label, update, [
    request("POST", "api/schedule/decide", { decisions }),
  ]);
};

const save = (making: Making, input: Input): Change => {
  const id = typeof input.id === "string" ? input.id : null;
  const row = id === null ? null : rowOf(making, id);
  const draft = draftIn(input);
  const found = inputOf(draft, row, making.today);
  if ("error" in found) throw new Error(found.error);
  const name = draft.name.trim();
  if (!row) return added(making, found.input);
  if (Object.keys(found.input).length)
    return edited(making, row.entry.id, found.input, `Saved ${name}`);
  if (row.entry.state !== "suggested") return nothing();
  return deciding(making, [{ id: row.entry.id, decision: "confirm" }], `Confirmed ${name}`);
};

const decide = (making: Making, input: Input): Change => {
  const decision = text(input, "decision");
  if (decision !== "confirm" && decision !== "dismiss" && decision !== "end")
    throw new Error("decision must be confirm, dismiss or end");
  const ids = Array.isArray(input.ids) ? (input.ids as string[]) : [];
  const rows = ids.map((id) => rowOf(making, id));
  const [first] = rows;
  if (!first) throw new Error("ids must name an entry");
  const label = (() => {
    if (decision === "end") return endedText(first.title, first.entry, making.today);
    const word = decision === "confirm" ? "Confirmed" : "Dismissed";
    return `${word} ${rows.length > 1 ? rows.length : first.title}`;
  })();
  return deciding(
    making,
    ids.map((id) => ({ id, decision })),
    label,
  );
};

const answered = (offer: ProposedEdit) => {
  if (offer.reason === "amount") return offer.amountCents;
  return offer.reason === "ended" ? offer.endsOn : offer.payee;
};

const offered = (making: Making, input: Input): Change => {
  const row = rowOf(making, text(input, "id"));
  const offer = row.edits.find((e) => e.reason === input.reason);
  if (!offer) throw new Error("That offer is gone");
  const { id } = row.entry;
  if (!flag(input, "accept")) {
    const decision: Decision = {
      id,
      decision: "dismiss-edit",
      reason: offer.reason,
      value: answered(offer),
    };
    return deciding(making, [decision], `Dismissed ${row.title}`);
  }
  const label = `Updated ${row.title}`;
  if (offer.reason === "ended")
    return deciding(making, [{ id, decision: "end", endsOn: offer.endsOn }], label);
  const fields =
    offer.reason === "amount"
      ? { amountCents: offer.amountCents, amountFrom: offer.since }
      : { addPayees: [offer.payee] };
  return edited(making, id, fields, label);
};

const remove = (making: Making, input: Input): Change => {
  const row = rowOf(making, text(input, "id"));
  const { id } = row.entry;
  return scheduleWrite(
    making.world,
    `Deleted ${row.title}`,
    (s) => ({ ...s, schedule: (s.schedule ?? []).filter((e) => e.id !== id) }),
    [request("DELETE", pathOf(id))],
  );
};

export const scheduleMakers = {
  scheduleSave: save,
  scheduleDecide: decide,
  scheduleOffer: offered,
  scheduleDelete: remove,
};
