import { type ChangeBatch, type NameOf, runSummary } from "@finances/core";
import { Bot } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { useGradual } from "../../hooks/useGradual.ts";
import { actorView, sessionKey, sessionPending } from "../../lib/activity.ts";
import { BatchRow } from "./BatchRow.tsx";
import { SkippedChip } from "./SkippedChip.tsx";

export const SessionRow = ({
  sessionId,
  batches,
  all,
  nameOf,
  busyId,
  skipped,
  onUndo,
  onRedo,
  onUndoSession,
  blockerFor,
}: {
  sessionId: string;
  batches: ChangeBatch[];
  all: ChangeBatch[];
  nameOf: NameOf;
  busyId: string | null;
  skipped: Record<string, number>;
  onUndo: (batch: ChangeBatch) => void;
  onRedo: (batch: ChangeBatch) => void;
  onUndoSession: (sessionId: string) => void;
  blockerFor: (
    key: string,
    own: ChangeBatch[],
  ) => Exclude<ComponentProps<typeof BatchRow>["blocker"], undefined>;
}) => {
  const first = batches[0];
  const name = first ? actorView(first.actor).name : "Agent";
  const { changeCount } = runSummary(batches);
  const runName = batches.find((b) => b.run)?.run?.name;
  const pending = sessionPending(batches);
  const drawn = useGradual(batches.length);
  const skippedCount = skipped[sessionKey(sessionId)] ?? 0;
  return (
    <li className="act-session" data-session={sessionId}>
      <div className="act-session-head">
        <span className="act-ico agent">
          <Bot size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h3>{name}</h3>
        {runName ? <span className="act-run-name">{runName}</span> : null}
        <Chip tone="accent">{changeCount === 1 ? "1 change" : `${changeCount} changes`}</Chip>
        {pending.length > 0 ? (
          <Button
            className="act-session-undo"
            disabled={busyId === sessionKey(sessionId)}
            aria-label={`Undo session by ${name}`}
            onClick={() => onUndoSession(sessionId)}
          >
            Undo session
          </Button>
        ) : null}
        {pending.length === 0 || skippedCount > 0 ? (
          <span className="act-session-status">
            {pending.length === 0 ? <span className="act-undone">Undone</span> : null}
            {skippedCount > 0 ? <SkippedChip count={skippedCount} /> : null}
          </span>
        ) : null}
      </div>
      <ul className="act-session-list">
        {batches.slice(0, drawn).map((batch) => (
          <BatchRow
            key={batch.id}
            batch={batch}
            batches={all}
            nameOf={nameOf}
            busy={busyId === batch.id}
            skipped={skipped[batch.id] ?? 0}
            blocker={blockerFor(batch.id, [batch])}
            onUndo={onUndo}
            onRedo={onRedo}
          />
        ))}
      </ul>
    </li>
  );
};
