import { useEffect, useRef } from "react";
import { Button } from "../components/Button.tsx";
import { PageHead } from "../components/ui.tsx";
import { useActivity } from "../hooks/useActivity.ts";
import { dayLabel, groupBatchesByDay } from "../lib/activity.ts";
import { BatchRow } from "./activity/BatchRow.tsx";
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
  const { batches, hasMore, status, busyId, nameOf, more, undo, retry } = useActivity();
  const groups = groupBatchesByDay(batches);
  return (
    <>
      <PageHead title="Activity" />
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
            {group.batches.map((batch) => (
              <BatchRow
                key={batch.id}
                batch={batch}
                batches={batches}
                nameOf={nameOf}
                busy={busyId === batch.id}
                onUndo={undo}
              />
            ))}
          </ul>
        </section>
      ))}
      {hasMore ? <MoreButton onMore={more} /> : null}
    </>
  );
};
