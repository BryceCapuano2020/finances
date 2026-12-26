import type { ChangeBatch, NameOf } from "@finances/core";
import { ArrowRight, Bot, ListFilter, RefreshCw, User } from "lucide-react";
import { useState } from "react";
import type { ActivityStatus } from "../../hooks/useActivity.ts";
import { useLongPress } from "../../hooks/useLongPress.ts";
import { actorView, historySummary } from "../../lib/activity.ts";
import { shortDate } from "../../lib/dates.ts";
import { ruleHref } from "../../lib/hashRoute.ts";
import { Button } from "../Button.tsx";

const ICONS = { user: User, rule: ListFilter, agent: Bot, sync: RefreshCw };

const Actor = ({ batch }: { batch: ChangeBatch }) => {
  const actor = actorView(batch.actor);
  const Icon = ICONS[actor.kind];
  const inner = (
    <>
      <Icon size={12} strokeWidth={1.75} aria-hidden="true" />
      {actor.kind === "rule" ? "Rule" : actor.name}
    </>
  );
  return batch.actor.kind === "rule" ? (
    <a className="obj-actor muted small" href={ruleHref(batch.actor.ruleId)} data-actor="rule">
      {inner}
    </a>
  ) : (
    <span className="obj-actor muted small">{inner}</span>
  );
};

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
  const { what, field, from, to } = historySummary(batch, nameOf);
  return (
    <li
      className={batch.undoneBy ? "undone" : ""}
      data-batch={batch.id}
      data-armed={armed || undefined}
      {...press}
    >
      <span className="muted small num">{shortDate(batch.at.slice(0, 10))}</span>
      <span className="obj-history-what">
        <span className="obj-history-change">
          {field ? <span className="act-field">{field}</span> : null}
          {from === null ? null : (
            <>
              {from}
              <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
            </>
          )}
          {to}
        </span>
        <Actor batch={batch} />
      </span>
      {batch.undoneBy ? (
        <span className="muted small">Undone</span>
      ) : batch.counts || batch.relink ? null : (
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

const SHOWN = 3;

export const HistoryList = ({
  batches,
  nameOf,
  busyId,
  status,
  onRetry,
  onUndo,
}: {
  batches: ChangeBatch[];
  nameOf: NameOf;
  busyId: string | null;
  status: ActivityStatus;
  onRetry: () => void;
  onUndo: (batch: ChangeBatch) => void;
}) => {
  const [all, setAll] = useState(false);
  const rows = all ? batches : batches.slice(0, SHOWN);
  if (status === "loading") return <div className="obj-history-hold" aria-hidden="true" />;
  if (status === "failed")
    return (
      <p className="muted small obj-history-failed" role="alert">
        Can't load <Button onClick={onRetry}>Retry</Button>
      </p>
    );
  return batches.length === 0 ? (
    <p className="muted small">No changes yet</p>
  ) : (
    <>
      <ul className="obj-history">
        {rows.map((batch) => (
          <HistoryItem
            key={batch.id}
            batch={batch}
            nameOf={nameOf}
            busy={busyId === batch.id}
            onUndo={onUndo}
          />
        ))}
      </ul>
      {batches.length > SHOWN && !all ? (
        <button type="button" className="btn ghost obj-more" onClick={() => setAll(true)}>
          Show all
        </button>
      ) : null}
    </>
  );
};
