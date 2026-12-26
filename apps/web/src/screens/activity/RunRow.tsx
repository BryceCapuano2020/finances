import type { ChangeBatch } from "@finances/core";
import { Pause, Play, RefreshCw, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { timeLabel } from "../../lib/activity.ts";
import { type RunRefusal, runWords, type SyncRunView } from "../../lib/syncRuns.ts";
import { RunBlockers, RunQuestion } from "./RunQuestion.tsx";
import { UndoneAction } from "./UndoneAction.tsx";

const lost = (n: number): string => `${n === 1 ? "1 edit" : `${n} edits`} would be lost`;

export const RunRow = ({
  run,
  batches = [],
  canUndo,
  busy,
  onAsk,
  onUndo,
  refused,
  onDismiss,
}: {
  run: SyncRunView;
  batches?: ChangeBatch[];
  canUndo: boolean;
  busy: boolean;
  onAsk: (run: SyncRunView) => Promise<number | null>;
  onUndo: (run: SyncRunView, dropEdits?: number) => Promise<void>;
  refused: RunRefusal | null;
  onDismiss: () => void;
}) => {
  const why = !run.undone && canUndo ? refused : null;
  const asking = why?.droppable ? why : null;
  const row = useRef<HTMLLIElement>(null);
  const asked = useRef(false);
  const words = runWords(run);
  const [edits, setEdits] = useState<number | null>(null);
  const confirming = edits !== null && !run.undone && canUndo && !why;
  const open = asking !== null || confirming;
  const going = asking?.edits ?? edits ?? 0;
  const says = [run.linked === null || !asking ? words.ask : null, going ? lost(going) : null]
    .filter(Boolean)
    .join(". ");
  const ask = async () => {
    if (run.linked !== null) return setEdits(0);
    asked.current = true;
    setEdits(await onAsk(run));
  };
  useEffect(() => {
    if (!canUndo || run.undone) setEdits(null);
  }, [canUndo, run.undone]);
  useEffect(() => {
    if (open) asked.current = true;
    else if (asked.current && !busy) {
      asked.current = false;
      if (!document.activeElement?.matches("a, button, input, select, textarea"))
        row.current?.querySelector<HTMLElement>("[data-undo]")?.focus();
    }
  }, [open, busy]);
  return (
    <li
      ref={row}
      tabIndex={-1}
      className={`act-run${run.undone ? " undone" : ""}`}
      data-run={run.id}
      data-batch={batches.map((b) => b.id).join(" ")}
    >
      <div className="act-row">
        <span className="act-cells">
          <span className="act-time">{timeLabel(run.at)}</span>
          <span className="act-who">
            <span className="act-ico sync">
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="act-name">{words.title}</span>
          </span>
          <span className="act-what">
            {words.note ? <span className="act-pill">{words.note}</span> : null}
            {run.counts.added > 0 ? (
              <span className="act-pill">{run.counts.added} added</span>
            ) : null}
            {run.counts.updated > 0 ? (
              <span className="act-pill plain">{run.counts.updated} updated</span>
            ) : null}
            {run.counts.removed > 0 ? (
              <span className="act-pill plain">{run.counts.removed} removed</span>
            ) : null}
          </span>
        </span>
        <span className="act-total">{words.total}</span>
        <span className="act-action">
          {run.undone ? (
            <UndoneAction time={run.undoneTime} label={run.bank} busy={busy} onRedo={undefined} />
          ) : canUndo && !open ? (
            <Button data-undo disabled={busy} aria-label={words.spoken} onClick={ask}>
              <Undo2 size={14} strokeWidth={1.75} aria-hidden="true" />
              {words.undo}
            </Button>
          ) : null}
        </span>
      </div>
      {open ? (
        <RunQuestion
          says={says}
          busy={busy}
          onCancel={() => {
            setEdits(null);
            if (asking) onDismiss();
          }}
          onConfirm={() => onUndo(run, going || undefined).then(() => setEdits(null))}
        />
      ) : null}
      {why && !why.droppable ? <RunBlockers refusal={why} /> : null}
    </li>
  );
};

export const PausedRow = ({
  name,
  itemId,
  time,
  onResume,
}: {
  name: string;
  itemId: string;
  time: string | null;
  onResume: () => void;
}) => (
  <li className="act-run act-paused" data-paused={itemId}>
    <div className="act-row">
      <span className="act-cells">
        <span className="act-time">{time ?? ""}</span>
        <span className="act-who">
          <span className="act-ico paused">
            <Pause size={15} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="act-name">{name}</span>
        </span>
        <span className="act-what">
          <span className="act-state">Paused</span>
        </span>
      </span>
      <span className="act-total" />
      <span className="act-action">
        <Button variant="primary" onClick={onResume}>
          <Play size={14} strokeWidth={1.75} aria-hidden="true" />
          Resume
        </Button>
      </span>
    </div>
  </li>
);
