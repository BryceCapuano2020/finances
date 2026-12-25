import { type ChangeGroup, isUndoable, type NameOf } from "@finances/core";
import { ArrowRight, Bot, User } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Reveal } from "../../components/Reveal.tsx";
import {
  actorView,
  batchSummary,
  createdValue,
  groupCount,
  groupSummary,
  timeLabel,
} from "../../lib/activity.ts";
import type { Blocker } from "../../lib/syncRuns.ts";
import { RunBlockers } from "./RunQuestion.tsx";
import { UndoneAction } from "./UndoneAction.tsx";

const ICONS = { user: User, agent: Bot };

const Change = ({ field, from, to }: { field: string | null; from: string | null; to: string }) => (
  <>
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

export const GroupRow = ({
  group,
  nameOf,
  busy,
  blocker = null,
  onUndo,
  onRedo,
}: {
  group: ChangeGroup;
  nameOf: NameOf;
  busy: boolean;
  blocker?: Blocker | null;
  onUndo: (group: ChangeGroup) => unknown;
  onRedo: (group: ChangeGroup) => unknown;
}) => {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const newest = group.batches[0];
  if (!newest) return null;
  const actor = actorView(newest.actor);
  const Icon = actor.kind === "agent" ? ICONS.agent : ICONS.user;
  const { what, field, from, to } = groupSummary(group, nameOf);
  const value = createdValue(group, nameOf);
  return (
    <li
      ref={row}
      tabIndex={-1}
      className={`act-group${group.undoneBy ? " undone" : ""}`}
      data-group={newest.id}
    >
      <div className="act-row">
        <div className="act-cells">
          <span className="act-time">{timeLabel(newest.at)}</span>
          <span className="act-who">
            <span className={`act-ico ${actor.kind}`}>
              <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="act-name">{actor.name}</span>
          </span>
          <span className="act-what">
            <span className="act-obj">{what}</span>
            {group.noNet ? (
              <span className="act-chip">{to}</span>
            ) : (
              <Change field={field} from={from} to={to} />
            )}
            {value ? <span className="act-pill">{value}</span> : null}
            <span className="act-count">{groupCount(group)}</span>
          </span>
        </div>
        <span className="act-total" />
        <span className="act-action">
          {group.undoneBy ? (
            <UndoneAction
              time={null}
              label={what}
              busy={busy}
              onRedo={
                group.batches.every(isUndoable)
                  ? () => Promise.resolve(onRedo(group)).then(() => row.current?.focus())
                  : undefined
              }
            />
          ) : group.noNet || !group.batches.every(isUndoable) ? null : (
            <Button
              disabled={busy}
              aria-label={`Undo ${what}`}
              onClick={() => Promise.resolve(onUndo(group)).then(() => row.current?.focus())}
            >
              Undo
            </Button>
          )}
        </span>
      </div>
      {blocker ? (
        <RunBlockers refusal={{ edits: 0, droppable: false, blockers: [blocker] }} />
      ) : null}
      <button
        type="button"
        className="act-more act-group-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        Details
      </button>
      <Reveal open={open}>
        <ul className="act-group-list">
          {group.batches.map((batch) => {
            const entry = batchSummary(batch, nameOf);
            return (
              <li key={batch.id}>
                <span className="act-time">{timeLabel(batch.at)}</span>
                <Change field={entry.field} from={entry.from} to={entry.to} />
              </li>
            );
          })}
        </ul>
      </Reveal>
    </li>
  );
};
