import type { ChangeBatch, NameOf } from "@finances/core";
import { ArrowRight, Bot, ListFilter, RefreshCw, User } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import {
  actorView,
  batchMoney,
  batchSummary,
  skippedLabel,
  timeLabel,
  undoneAt,
} from "../../lib/activity.ts";
import { Amount } from "./Amount.tsx";
import { BatchDetail } from "./BatchDetail.tsx";

const ICONS = { user: User, rule: ListFilter, agent: Bot, sync: RefreshCw };

const Outcome = ({ batch, nameOf }: { batch: ChangeBatch; nameOf: NameOf }) => {
  const money = batch.counts ? null : batchMoney(batch);
  const { counts } = batch;
  if (counts)
    return (
      <>
        <span className="act-obj">Bank feed</span>
        {counts.added > 0 ? <span className="act-pill">{counts.added} added</span> : null}
        {counts.updated > 0 ? <span className="act-pill">{counts.updated} updated</span> : null}
        {counts.removed > 0 ? <span className="act-pill">{counts.removed} removed</span> : null}
      </>
    );
  const { what, from, to } = batchSummary(batch, nameOf);
  return (
    <>
      <span className="act-obj">{what}</span>
      {money ? (
        <span className="act-line-total">
          <Amount money={money} />
        </span>
      ) : null}
      {from === null ? null : (
        <>
          <span className="act-pill old">{from}</span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </>
      )}
      <span className="act-pill">{to}</span>
    </>
  );
};

export const BatchRow = ({
  batch,
  batches,
  nameOf,
  busy,
  skipped = 0,
  onUndo,
}: {
  batch: ChangeBatch;
  batches: ChangeBatch[];
  nameOf: NameOf;
  busy: boolean;
  skipped?: number;
  onUndo: (batch: ChangeBatch) => void;
}) => {
  const [open, setOpen] = useState(false);
  const actor = actorView(batch.actor);
  const Icon = ICONS[actor.kind];
  const expandable = batch.rows.length > 0;
  const reversed = batch.undoneBy !== undefined;
  const undoneTime = undoneAt(batch, batches);
  const { what } = batchSummary(batch, nameOf);
  const money = batch.counts ? null : batchMoney(batch);
  return (
    <li className={`act-batch${reversed ? " undone" : ""}`}>
      <div className="act-row">
        <button
          type="button"
          className="act-toggle"
          aria-expanded={expandable ? open : undefined}
          disabled={!expandable}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="act-cells">
            <span className="act-time">{timeLabel(batch.at)}</span>
            <span className="act-who">
              <span className={`act-ico ${actor.kind}`}>
                <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="act-name">{actor.name}</span>
            </span>
            <span className="act-what">
              <Outcome batch={batch} nameOf={nameOf} />
            </span>
          </span>
        </button>
        <span className="act-total">
          <Amount money={money} />
        </span>
        <span className="act-action">
          {reversed ? (
            <>
              <span className="act-chip">{undoneTime ? `Undone ${undoneTime}` : "Undone"}</span>
              {skipped > 0 ? (
                <span className="act-chip skipped">{skippedLabel(skipped)}</span>
              ) : null}
            </>
          ) : batch.counts ? null : (
            <Button disabled={busy} aria-label={`Undo ${what}`} onClick={() => onUndo(batch)}>
              Undo
            </Button>
          )}
        </span>
      </div>
      {open ? <BatchDetail batch={batch} nameOf={nameOf} /> : null}
    </li>
  );
};
