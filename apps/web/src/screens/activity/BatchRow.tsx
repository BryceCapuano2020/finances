import { type ChangeBatch, isUndoable, type NameOf } from "@finances/core";
import { ArrowRight, Bot, ListFilter, RefreshCw, User } from "lucide-react";
import { memo, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import {
  actorView,
  batchMoney,
  batchSummary,
  feedTitle,
  timeLabel,
  undoneAt,
} from "../../lib/activity.ts";
import type { Blocker } from "../../lib/syncRuns.ts";
import { Amount } from "./Amount.tsx";
import { BatchDetail } from "./BatchDetail.tsx";
import { RunBlockers } from "./RunQuestion.tsx";
import { SkippedChip } from "./SkippedChip.tsx";
import { UndoneAction } from "./UndoneAction.tsx";

const ICONS = { user: User, rule: ListFilter, agent: Bot, sync: RefreshCw };

const Outcome = ({ batch, nameOf }: { batch: ChangeBatch; nameOf: NameOf }) => {
  const money = batch.counts ? null : batchMoney(batch);
  const { counts } = batch;
  if (counts)
    return (
      <>
        <span className="act-obj">{feedTitle(batch)}</span>
        {counts.added > 0 ? <span className="act-pill">{counts.added} added</span> : null}
        {counts.updated > 0 ? <span className="act-pill">{counts.updated} updated</span> : null}
        {counts.removed > 0 ? <span className="act-pill">{counts.removed} removed</span> : null}
      </>
    );
  const { what, field, from, to } = batchSummary(batch, nameOf);
  return (
    <>
      <span className="act-obj">{what}</span>
      {money ? (
        <span className="act-line-total">
          <Amount money={money} />
        </span>
      ) : null}
      {field ? <span className="act-field">{field}</span> : null}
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

export const BatchRow = memo(
  ({
    batch,
    batches,
    nameOf,
    busy,
    skipped = 0,
    fresh = false,
    blocker = null,
    onUndo,
    onRedo,
  }: {
    batch: ChangeBatch;
    batches: ChangeBatch[];
    nameOf: NameOf;
    busy: boolean;
    skipped?: number;
    fresh?: boolean;
    blocker?: Blocker | null;
    onUndo: (batch: ChangeBatch) => unknown;
    onRedo?: (batch: ChangeBatch) => unknown;
  }) => {
    const [open, setOpen] = useState(false);
    const row = useRef<HTMLLIElement>(null);
    const actor = actorView(batch.actor);
    const Icon = ICONS[actor.kind];
    const expandable = batch.rows.length > 0;
    const reversed = batch.undoneBy !== undefined;
    const undoneTime = undoneAt(batch, batches);
    const { what } = batchSummary(batch, nameOf);
    const money = batch.counts ? null : batchMoney(batch);
    return (
      <li
        ref={row}
        tabIndex={-1}
        className={`act-batch${reversed ? " undone" : ""}${fresh ? " fresh" : ""}`}
      >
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
              <UndoneAction
                time={undoneTime}
                label={what}
                busy={busy}
                onRedo={
                  onRedo && !batch.counts && isUndoable(batch) && batch.actor.kind !== "sync"
                    ? () => Promise.resolve(onRedo(batch)).then(() => row.current?.focus())
                    : undefined
                }
              />
            ) : batch.counts || !isUndoable(batch) ? null : (
              <Button
                disabled={busy}
                aria-label={`Undo ${what}`}
                onClick={() => Promise.resolve(onUndo(batch)).then(() => row.current?.focus())}
              >
                Undo
              </Button>
            )}
          </span>
        </div>
        {skipped > 0 ? (
          <div className="act-skipnote">
            <SkippedChip count={skipped} />
          </div>
        ) : null}
        {blocker ? (
          <RunBlockers refusal={{ edits: 0, droppable: false, blockers: [blocker] }} />
        ) : null}
        {open ? <BatchDetail batch={batch} nameOf={nameOf} /> : null}
      </li>
    );
  },
);
