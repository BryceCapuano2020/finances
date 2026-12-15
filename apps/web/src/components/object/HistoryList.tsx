import type { ChangeBatch, NameOf } from "@finances/core";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { useLongPress } from "../../hooks/useLongPress.ts";
import { actorView, batchSummary } from "../../lib/activity.ts";
import { shortDate } from "../../lib/dates.ts";
import { Button } from "../Button.tsx";

const HistoryItem = ({
  batch,
  nameOf,
  busy,
  onUndo,
}: {
  batch: ChangeBatch;
  nameOf: NameOf;
  busy: boolean;
  onUndo: (batch: ChangeBatch) => void;
}) => {
  const [armed, setArmed] = useState(false);
  const press = useLongPress(() => setArmed(true));
  const { what, from, to } = batchSummary(batch, nameOf);
  return (
    <li
      className={batch.undoneBy ? "undone" : ""}
      data-batch={batch.id}
      data-armed={armed || undefined}
      {...press}
    >
      <span className="muted small num">{shortDate(batch.at.slice(0, 10))}</span>
      <span className="obj-history-what">
        <span>{what}</span>
        <span className="muted small obj-history-change">
          {from === null ? null : (
            <>
              {from}
              <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
            </>
          )}
          {to}
        </span>
        <span className="muted small">{actorView(batch.actor).name}</span>
      </span>
      {batch.undoneBy ? (
        <span className="muted small">Undone</span>
      ) : batch.counts ? null : (
        <Button
          className="obj-reveal"
          disabled={busy}
          aria-label={`Undo ${what}`}
          onClick={() => onUndo(batch)}
        >
          Undo
        </Button>
      )}
    </li>
  );
};

export const HistoryList = ({
  batches,
  nameOf,
  busyId,
  onUndo,
}: {
  batches: ChangeBatch[];
  nameOf: NameOf;
  busyId: string | null;
  onUndo: (batch: ChangeBatch) => void;
}) =>
  batches.length === 0 ? (
    <p className="muted small">No changes yet</p>
  ) : (
    <ul className="obj-history">
      {batches.map((batch) => (
        <HistoryItem
          key={batch.id}
          batch={batch}
          nameOf={nameOf}
          busy={busyId === batch.id}
          onUndo={onUndo}
        />
      ))}
    </ul>
  );
