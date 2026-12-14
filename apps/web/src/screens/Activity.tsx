import { useEffect, useRef } from "react";
import { Button } from "../components/Button.tsx";
import { Chip } from "../components/Chip.tsx";
import { PageHead } from "../components/ui.tsx";
import { useActivity } from "../hooks/useActivity.ts";
import { dayEntries, dayLabel, groupBatchesByDay } from "../lib/activity.ts";
import { useLocation } from "../router.ts";
import { BatchRow } from "./activity/BatchRow.tsx";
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
  const { batches, hasMore, status, busyId, skipped, nameOf, more, undo, undoSession, retry } =
    useActivity(connection);
  const groups = groupBatchesByDay(batches);
  const agent = batches.find((b) => b.actor.kind === "agent")?.actor;
  const filterName = connection === "app" ? "App" : agent && "name" in agent ? agent.name : "Agent";
  return (
    <>
      <PageHead title="Activity" />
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
      {status === "ready" && groups.length === 0 ? <p className="muted">Nothing yet</p> : null}
      {groups.map((group) => (
        <section key={group.date} className="act-day">
          <h2>{dayLabel(group.date)}</h2>
          <ul className="act-list">
            {dayEntries(group.batches).map((entry) =>
              entry.kind === "session" ? (
                <SessionRow
                  key={entry.sessionId}
                  sessionId={entry.sessionId}
                  batches={entry.batches}
                  all={batches}
                  nameOf={nameOf}
                  busyId={busyId}
                  skipped={skipped}
                  onUndo={undo}
                  onUndoSession={undoSession}
                />
              ) : (
                <BatchRow
                  key={entry.batch.id}
                  batch={entry.batch}
                  batches={batches}
                  nameOf={nameOf}
                  busy={busyId === entry.batch.id}
                  skipped={skipped[entry.batch.id] ?? 0}
                  onUndo={undo}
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
