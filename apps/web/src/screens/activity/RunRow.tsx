import { Pause, Play, RefreshCw, Undo2 } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { timeLabel } from "../../lib/activity.ts";
import type { SyncRunView } from "../../lib/syncRuns.ts";

const rows = (n: number): string => `${n} ${n === 1 ? "row" : "rows"}`;

export const RunRow = ({
  run,
  canUndo,
  busy,
  onUndo,
}: {
  run: SyncRunView;
  canUndo: boolean;
  busy: boolean;
  onUndo: (run: SyncRunView) => void;
}) => (
  <li className={`act-run${run.undone ? " undone" : ""}`} data-run={run.id}>
    <div className="act-row">
      <span className="act-cells">
        <span className="act-time">{timeLabel(run.at)}</span>
        <span className="act-who">
          <span className="act-ico sync">
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="act-name">{run.bank}</span>
        </span>
        <span className="act-what">
          {run.counts.added > 0 || (run.counts.updated === 0 && run.counts.removed === 0) ? (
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
      <span className="act-total">{rows(run.total)}</span>
      <span className="act-action">
        {run.undone ? (
          <span className="act-chip">
            Undone{run.undoneTime ? <span className="act-long"> {run.undoneTime}</span> : null}
          </span>
        ) : canUndo ? (
          <Button
            disabled={busy}
            aria-label={`Undo sync for ${run.bank}`}
            onClick={() => onUndo(run)}
          >
            <Undo2 size={14} strokeWidth={1.75} aria-hidden="true" />
            Undo sync
          </Button>
        ) : null}
      </span>
    </div>
  </li>
);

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
