import { activityEntries, type ChangeBatch, runKeys } from "@finances/core";
import { type Params, prepare, text, type View } from "../context.ts";
import { demoBanks, type Op, replay } from "./demo.ts";
import { dayLabel, entriesByDay, isRunBatch, nameLookup, shownBatches } from "./log.ts";
import { action, batchRow, groupRow, type Naming, runRow, sessionRow } from "./rows.ts";
import { newestRunIds, runView, type SyncRunView } from "./sync-runs.ts";

interface Bank {
  itemId: string;
  institutionName: string;
  status: string;
}

const PAGE_SIZE = 50;

const json = (value: string | null): any => (value === null ? null : JSON.parse(value));

const connectionOf = (batch: ChangeBatch): string | undefined =>
  batch.connectionId ?? (batch.actor.kind === "agent" ? batch.actor.connectionId : undefined);

const pagePath = (cursor: string | null, connection: string | null): string =>
  `api/changes?limit=${PAGE_SIZE}${cursor ? `&before=${cursor}` : ""}${
    connection ? `&connection=${encodeURIComponent(connection)}` : ""
  }`;

const served = (params: Params, connection: string | null) => {
  const pages = ((params.pages as string[] | undefined) ?? []).map(
    (page) => JSON.parse(page) as { batches?: ChangeBatch[]; next?: string | null },
  );
  const last = pages.at(-1);
  const cursor = last?.next ?? null;
  return {
    batches: pages.flatMap((p) => p.batches ?? []),
    next: !last || cursor ? pagePath(cursor, connection) : null,
    loaded: pages.length > 0,
    skipped: (params.skipped as Record<string, number> | undefined) ?? {},
    banks: (json(text(params, "banks"))?.items ?? []) as Bank[],
  };
};

const demoLog = (params: Params, connection: string | null, today: string) => {
  const done = replay((params.ops as Op[] | undefined) ?? [], today);
  return {
    batches: connection
      ? done.batches.filter((b) =>
          connection === "app" ? !connectionOf(b) : connectionOf(b) === connection,
        )
      : done.batches,
    next: null,
    loaded: true,
    skipped: done.skipped,
    banks: demoBanks.map((b) => (done.paused.has(b.itemId) ? { ...b, status: "paused" } : b)),
  };
};

const filterName = (params: Params, connection: string, batches: ChangeBatch[]): string => {
  if (connection === "app") return "App";
  const agent = batches.find((b) => b.actor.kind === "agent")?.actor;
  if (agent && "name" in agent) return agent.name;
  const listed = json(text(params, "connections")) as { id: string; client_name: string }[] | null;
  return listed?.find?.((c) => c.id === connection)?.client_name ?? "Agent";
};

export const activity: View = (context, params = {}) => {
  const { money } = prepare(context, params);
  const { snapshot, today } = context;
  const connection = text(params, "connection");
  const log =
    params.demo === true ? demoLog(params, connection, today) : served(params, connection);
  const { batches, banks } = log;
  const naming: Naming = {
    nameOf: nameLookup(snapshot.categories, snapshot.tags, snapshot.accounts),
    money,
    batches,
    skipped: log.skipped,
  };
  const visible = shownBatches(batches);
  const bankOf = (id: string) => banks.find((b) => b.itemId === id)?.institutionName;
  const runs = new Map<string, SyncRunView>();
  const runKey = runKeys(batches);
  for (const batch of visible.filter(isRunBatch)) {
    const key = runKey(batch);
    if (runs.has(key)) continue;
    const own = batches.filter((b) => isRunBatch(b) && runKey(b) === key);
    runs.set(key, runView(batch.sessionId ?? "", own, batches, bankOf));
  }
  const newest = newestRunIds([...runs.values()]);
  const days = entriesByDay(activityEntries(visible, batches)).map(({ date, entries }) => ({
    id: date,
    title: dayLabel(date),
    rows: entries.flatMap((entry): object[] => {
      if (entry.kind === "batch") return [batchRow(entry.batch, naming)];
      if (entry.kind === "group") return [groupRow(entry.group, naming)];
      if (entry.kind === "session") return [sessionRow(entry.sessionId, entry.batches, naming)];
      const run = runs.get(entry.key);
      return run ? [runRow(run, newest.has(run.key))] : [];
    }),
  }));
  const paused = banks
    .filter((b) => b.status === "paused" && !connection)
    .map((b) => ({
      id: b.itemId,
      name: b.institutionName,
      state: "Paused",
      time:
        [...runs.values()].find((r) => r.itemId === b.itemId && r.undoneTime)?.undoneTime ?? null,
      resume: action(
        "Resume",
        `Resume ${b.institutionName}`,
        `api/plaid/items/${b.itemId}/resume`,
        { kind: "resume", id: b.itemId, done: `Resumed ${b.institutionName}` },
      ),
    }));
  return {
    filter: connection ? { name: filterName(params, connection, batches) } : null,
    empty: log.loaded && days.length === 0 ? "Nothing yet" : null,
    paused,
    days,
    next: log.next,
    oldest: batches.at(-1)?.id ?? null,
    ids: batches.map((b) => b.id),
  };
};
