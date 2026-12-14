import type { ChangeBatch, NameOf } from "@finances/core";
import { Bot } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { actorView, sessionKey, sessionPending, skippedLabel } from "../../lib/activity.ts";
import { BatchRow } from "./BatchRow.tsx";

export const SessionRow = ({
  sessionId,
  batches,
  all,
  nameOf,
  busyId,
  skipped,
  onUndo,
  onUndoSession,
}: {
  sessionId: string;
  batches: ChangeBatch[];
  all: ChangeBatch[];
  nameOf: NameOf;
  busyId: string | null;
  skipped: Record<string, number>;
  onUndo: (batch: ChangeBatch) => void;
  onUndoSession: (sessionId: string) => void;
}) => {
  const first = batches[0];
  const name = first ? actorView(first.actor).name : "Agent";
  const changes = batches.filter((b) => !b.undoes);
  const pending = sessionPending(batches);
  const skippedCount = skipped[sessionKey(sessionId)] ?? 0;
  return (
    <li className="act-session" data-session={sessionId}>
      <div className="act-session-head">
        <span className="act-ico agent">
          <Bot size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h3>{name}</h3>
        <Chip tone="accent">{changes.length === 1 ? "1 change" : `${changes.length} changes`}</Chip>
        <span className="act-action">
          {pending.length > 0 ? (
            <Button
              disabled={busyId === sessionKey(sessionId)}
              aria-label={`Undo session by ${name}`}
              onClick={() => onUndoSession(sessionId)}
            >
              Undo session
            </Button>
          ) : (
            <>
              <span className="act-chip">Undone</span>
              {skippedCount > 0 ? (
                <span className="act-chip skipped">{skippedLabel(skippedCount)}</span>
              ) : null}
            </>
          )}
        </span>
      </div>
      <ul className="act-session-list">
        {batches.map((batch) => (
          <BatchRow
            key={batch.id}
            batch={batch}
            batches={all}
            nameOf={nameOf}
            busy={busyId === batch.id}
            skipped={skipped[batch.id] ?? 0}
            onUndo={onUndo}
          />
        ))}
      </ul>
    </li>
  );
};
