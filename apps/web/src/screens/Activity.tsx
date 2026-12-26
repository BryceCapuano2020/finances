import { activityEntries, type ChangeBatch, runKeys } from "@finances/core";
import { useEffect, useRef } from "react";
import { Button } from "../components/Button.tsx";
import { Chip } from "../components/Chip.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useActivity } from "../hooks/useActivity.ts";
import { useConnectionName } from "../hooks/useConnectionName.ts";
import { useResume } from "../hooks/useResume.ts";
import {
  dayLabel,
  dayOf,
  entriesByDay,
  groupId,
  isRunBatch,
  laterBlocker,
  shownBatches,
} from "../lib/activity.ts";
import { newestRunIds, runBatchOnRow, runView, type SyncRunView } from "../lib/syncRuns.ts";
import { useLocation } from "../router.ts";
import { BatchRow } from "./activity/BatchRow.tsx";
import { GroupRow } from "./activity/GroupRow.tsx";
import { PausedRow, RunRow } from "./activity/RunRow.tsx";
import { SessionRow } from "./activity/SessionRow.tsx";
import "./activity/activity.css";

const MoreButton = ({ onMore }: { onMore: () => void }) => {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) onMore();
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [onMore]);
  return (
    <button ref={ref} type="button" className="btn act-load" onClick={onMore}>
      More
    </button>
  );
};

export const Activity = () => {
  const connection = useLocation().params.get("connection");
  const {
    batches,
    hasMore,
    status,
    busyId,
    skipped,
    nameOf,
    more,
    undo,
    undoGroup,
    undoSession,
    askRun,
    undoRun,
    refused,
    stuck,
    runInFlight,
    dismissRefusal,
    redo,
    redoGroup,
    retry,
  } = useActivity(connection);
  const { plaidItems } = useData();
  const resume = useResume();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (status === "ready") seen.current = new Set(batches.map((b) => b.id));
  });
  const visible = shownBatches(batches);
  const groups = entriesByDay(activityEntries(visible, batches));
  const bankOf = (id: string) => plaidItems.find((i) => i.itemId === id)?.institutionName;
  const runs = new Map<string, SyncRunView>();
  const runKey = runKeys(batches);
  for (const batch of visible.filter(isRunBatch)) {
    const key = runKey(batch);
    if (runs.has(key)) continue;
    const own = batches.filter((b) => isRunBatch(b) && runKey(b) === key);
    runs.set(key, runView(batch.sessionId ?? "", own, batches, bankOf));
  }
  const newest = newestRunIds([...runs.values()]);
  const blockerFor = (key: string, own: ChangeBatch[]) => {
    const later = stuck === key ? laterBlocker(own, batches, nameOf) : null;
    const batch = later?.by ? batches.find((b) => b.id === later.id) : undefined;
    const run = batch ? runs.get(runKey(batch)) : undefined;
    const first = run && !run.undone ? runBatchOnRow(run, own, batches, runs, newest) : undefined;
    const target = first ? runs.get(runKey(first)) : undefined;
    if (!later || !first || !target) return later;
    const sync = target.linked === null;
    const name = sync ? "the bank sync" : `linking ${target.bank}`;
    return { ...later, id: first.id, date: dayOf(first.at), name, by: null, end: sync ? "." : "" };
  };
  const paused = plaidItems.filter((i) => i.status === "paused" && !connection);
  const pausedTime = (itemId: string) =>
    [...runs.values()].find((r) => r.itemId === itemId && r.undoneTime)?.undoneTime ?? null;
  const agent = batches.find((b) => b.actor.kind === "agent")?.actor;
  const named = agent && "name" in agent ? agent.name : null;
  const listed = useConnectionName(connection, named !== null);
  const filterName = connection === "app" ? "App" : (named ?? listed ?? "Agent");
  const pausedList =
    paused.length > 0 ? (
      <ul className="act-list act-paused-list">
        {paused.map((item) => (
          <PausedRow
            key={item.itemId}
            itemId={item.itemId}
            name={item.institutionName}
            time={pausedTime(item.itemId)}
            onResume={() => resume(item)}
          />
        ))}
      </ul>
    ) : null;
  return (
    <>
      <PageHead stable title="Activity" />
      {connection ? (
        <div className="act-filter">
          <Chip tone="accent">{filterName}</Chip>
          <a className="link" href="#/settings/activity">
            Clear
          </a>
        </div>
      ) : null}
      {status === "failed" ? (
        <div className="empty" role="alert">
          <h2>Can't load</h2>
          <Button variant="primary" onClick={retry}>
            Retry
          </Button>
        </div>
      ) : null}
      {status === "loading" ? <div className="list-hold" aria-hidden="true" /> : null}
      {status === "ready" && groups.length === 0 ? <p className="muted">Nothing yet</p> : null}
      {groups.length === 0 ? pausedList : null}
      {groups.map((group, index) => (
        <section key={group.date} className="act-day">
          <h2>{dayLabel(group.date)}</h2>
          {index === 0 ? pausedList : null}
          <ul className="act-list">
            {group.entries.map((entry) =>
              entry.kind === "group" ? (
                <GroupRow
                  key={groupId(entry.group)}
                  group={entry.group}
                  nameOf={nameOf}
                  busy={busyId === groupId(entry.group)}
                  blocker={blockerFor(groupId(entry.group), entry.group.batches)}
                  onUndo={undoGroup}
                  onRedo={redoGroup}
                />
              ) : entry.kind === "run" ? (
                runs.has(entry.key) ? (
                  <RunRow
                    key={entry.key}
                    run={runs.get(entry.key) as SyncRunView}
                    batches={entry.batches}
                    canUndo={newest.has(entry.key)}
                    busy={runInFlight || busyId === `session:${entry.sessionId}`}
                    onAsk={askRun}
                    onUndo={undoRun}
                    refused={refused?.runId === entry.sessionId ? refused : null}
                    onDismiss={dismissRefusal}
                  />
                ) : null
              ) : entry.kind === "session" ? (
                <SessionRow
                  key={entry.sessionId}
                  sessionId={entry.sessionId}
                  batches={entry.batches}
                  all={batches}
                  nameOf={nameOf}
                  busyId={busyId}
                  skipped={skipped}
                  onUndo={undo}
                  onRedo={redo}
                  onUndoSession={undoSession}
                  blockerFor={blockerFor}
                />
              ) : (
                <BatchRow
                  key={entry.batch.id}
                  batch={entry.batch}
                  batches={batches}
                  nameOf={nameOf}
                  busy={busyId === entry.batch.id}
                  blocker={blockerFor(entry.batch.id, [entry.batch])}
                  skipped={skipped[entry.batch.id] ?? 0}
                  fresh={
                    entry.batch.undoes !== undefined &&
                    seen.current !== null &&
                    !seen.current.has(entry.batch.id)
                  }
                  onUndo={undo}
                  onRedo={redo}
                />
              ),
            )}
          </ul>
        </section>
      ))}
      {hasMore ? <MoreButton onMore={more} /> : null}
    </>
  );
};
