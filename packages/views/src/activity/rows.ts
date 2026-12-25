import {
  type ChangeBatch,
  type ChangeGroup,
  isUndoable,
  type NameOf,
  runSummary,
} from "@finances/core";
import type { MoneyFormat } from "../format.ts";
import type { Op } from "./demo.ts";
import {
  actorView,
  batchMoney,
  batchSummary,
  createdValue,
  detailViews,
  groupCount,
  groupId,
  groupSummary,
  type Money,
  PREVIEW_ROWS,
  sessionKey,
  sessionPending,
  skippedLabel,
  timeLabel,
  undoneAt,
} from "./log.ts";
import type { SyncRunView } from "./sync-runs.ts";

export interface Naming {
  nameOf: NameOf;
  money: MoneyFormat;
  batches: ChangeBatch[];
  skipped: Record<string, number>;
}

const amount = (money: Money | null) =>
  money ? { text: money.text, tone: money.inflow ? "in" : null } : null;

export const action = (label: string, spoken: string, path: string, op: Op, body?: object) => ({
  label,
  spoken,
  path,
  body: body ? JSON.stringify(body) : null,
  op,
});

const changePath = (id: string) => `api/changes/${id}/undo`;

const blank = {
  field: null,
  from: null,
  to: null,
  pills: [] as string[],
  amount: null,
  total: null,
  count: null,
  chip: null,
  runName: null,
  undone: null,
  skipped: null,
  undo: null,
  redo: null,
  details: [] as object[],
  rows: [] as object[],
};

const skipNote = (count: number | undefined): string | null => (count ? skippedLabel(count) : null);

const countPills = (counts: { added: number; updated: number; removed: number }): string[] =>
  (["added", "updated", "removed"] as const)
    .filter((key) => counts[key] > 0)
    .map((key) => `${counts[key]} ${key}`);

const redoAction = (undoneBy: string, what: string, key?: string) =>
  action("Redo", `Redo ${what}`, changePath(undoneBy), {
    kind: "batch",
    id: undoneBy,
    ...(key ? { key } : {}),
    done: `Redid ${what}`,
  });

export const batchRow = (batch: ChangeBatch, { nameOf, money, batches, skipped }: Naming) => {
  const summary = batch.counts ? null : batchSummary(batch, nameOf, money);
  const { what } = summary ?? batchSummary(batch, nameOf, money);
  const time = undoneAt(batch, batches);
  const reversible = !batch.counts && isUndoable(batch);
  const redo =
    batch.undoneBy && reversible && batch.actor.kind !== "sync"
      ? redoAction(batch.undoneBy, what, batch.id)
      : null;
  const details = detailViews(batch.rows, nameOf, money);
  return {
    ...blank,
    id: batch.id,
    kind: "batch",
    time: timeLabel(batch.at),
    actor: actorView(batch.actor),
    ...(summary
      ? { title: summary.what, field: summary.field, from: summary.from, to: summary.to }
      : {
          title: "Bank feed",
          pills: countPills(batch.counts ?? { added: 0, updated: 0, removed: 0 }),
        }),
    amount: batch.counts ? null : amount(batchMoney(batch, money)),
    undone: batch.undoneBy === undefined ? null : redo || !time ? "Undone" : `Undone ${time}`,
    skipped: skipNote(skipped[batch.id]),
    undo:
      batch.undoneBy === undefined && reversible
        ? action("Undo", `Undo ${what}`, changePath(batch.id), {
            kind: "batch",
            id: batch.id,
            key: batch.id,
            done: `Undid ${what}`,
          })
        : null,
    redo,
    details: details.map(({ item, ...d }) => ({ ...d, title: item, amount: amount(d.amount) })),
    more: details.length > PREVIEW_ROWS ? `${details.length - PREVIEW_ROWS} more` : null,
    preview: PREVIEW_ROWS,
  };
};

export const groupRow = (group: ChangeGroup, naming: Naming) => {
  const { nameOf, money } = naming;
  const newest = group.batches[0] as ChangeBatch;
  const { what, field, from, to } = groupSummary(group, nameOf, money);
  const value = createdValue(group, nameOf, money);
  const id = groupId(group);
  const reversible = group.batches.every(isUndoable);
  const ids = group.batches.map((b) => b.id);
  return {
    ...blank,
    id,
    kind: "group",
    time: timeLabel(newest.at),
    actor: actorView(newest.actor),
    title: what,
    ...(group.noNet ? { chip: to } : { field, from, to }),
    pills: value ? [value] : [],
    count: groupCount(group),
    undone: group.undoneBy ? "Undone" : null,
    undo:
      !group.undoneBy && !group.noNet && reversible
        ? action(
            "Undo",
            `Undo ${what}`,
            "api/changes/group/undo",
            { kind: "group", id: group.id, ids, done: `Undid ${what}` },
            { ids },
          )
        : null,
    redo: group.undoneBy && reversible ? redoAction(group.undoneBy, what) : null,
    details: group.batches.map((batch) => {
      const entry = batchSummary(batch, nameOf, money);
      return {
        key: batch.id,
        title: timeLabel(batch.at),
        date: "",
        field: entry.field ?? "",
        before: entry.from ?? "",
        after: entry.to,
        amount: null,
      };
    }),
    more: null,
    preview: group.batches.length,
  };
};

export const sessionRow = (sessionId: string, batches: ChangeBatch[], naming: Naming) => {
  const first = batches[0] as ChangeBatch;
  const actor = actorView(first.actor);
  const { changeCount } = runSummary(batches);
  const key = sessionKey(sessionId);
  const pending = sessionPending(batches);
  return {
    ...blank,
    id: key,
    kind: "session",
    time: timeLabel(first.at),
    actor,
    title: actor.name,
    runName: batches.find((b) => b.run)?.run?.name ?? null,
    count: changeCount === 1 ? "1 change" : `${changeCount} changes`,
    undone: pending.length === 0 ? "Undone" : null,
    skipped: skipNote(naming.skipped[key]),
    undo:
      pending.length > 0
        ? action(
            "Undo session",
            `Undo session by ${actor.name}`,
            `api/changes/sessions/${sessionId}/undo`,
            {
              kind: "session",
              id: sessionId,
              key,
              done: "Undid session",
            },
          )
        : null,
    more: null,
    preview: 0,
    rows: batches.map((b) => batchRow(b, naming)),
  };
};

export const runRow = (run: SyncRunView, newest: boolean) => {
  const { added, updated, removed } = run.counts;
  const pills = countPills(run.counts);
  return {
    ...blank,
    id: `run:${run.key}`,
    kind: "run",
    time: timeLabel(run.at),
    actor: { kind: "sync", name: run.bank },
    title: run.bank,
    pills: added || updated || removed ? pills : ["0 added"],
    total: `${run.total} ${run.total === 1 ? "row" : "rows"}`,
    undone: run.undone ? (run.undoneTime ? `Undone ${run.undoneTime}` : "Undone") : null,
    undo:
      !run.undone && newest
        ? action("Undo sync", `Undo sync for ${run.bank}`, `api/plaid/runs/${run.id}/undo`, {
            kind: "run",
            id: run.id,
            itemId: run.itemId,
            done: `Undid sync for ${run.bank}`,
          })
        : null,
    more: null,
    preview: 0,
  };
};
