import { useLayoutEffect, useRef } from "react";
import { Button } from "../../components/Button.tsx";
import { dayLabel } from "../../lib/activity.ts";
import { objectPath, ruleHref, transactionHref } from "../../lib/hashRoute.ts";
import type { Blocker, RunRefusal } from "../../lib/syncRuns.ts";

const hrefOf = ({ type, id }: Blocker): string | null => {
  if (!id) return null;
  if (type === "rule") return ruleHref(id);
  if (type === "bill") return `#${objectPath({ kind: "bill", id })}`;
  return type === "transaction" ? transactionHref(id) : null;
};

export const RunBlockers = ({ refusal }: { refusal: RunRefusal }) => (
  <div className="act-ask" role="status">
    <span className="act-ask-label">Undo first</span>
    <ul className="act-ask-list">
      {refusal.blockers?.map((b, i, all) => {
        const href = hrefOf(b);
        const text = b.date ? `${b.name} ${dayLabel(b.date)}` : b.name;
        return (
          <li key={`${b.type} ${b.id ?? text}`}>
            {href ? <a href={href}>{text}</a> : text}
            {i === all.length - 1 && refusal.more ? <span>{refusal.more} more</span> : null}
          </li>
        );
      })}
    </ul>
  </div>
);

const showBatch = (id: string) => {
  const row = document.querySelector<HTMLElement>(`[data-batch~="${id}"]`);
  row?.scrollIntoView({ block: "center" });
  row?.focus();
};

export type LaterStep = Blocker & { by?: "sync" | "link" | null; end?: string };

export const UndoFirst = ({
  blocker: { id = "", name, date = "", by, end },
}: {
  blocker: LaterStep;
}) => (
  <div className="act-ask">
    <span role="status">
      {by ? (
        `Changed by the bank ${by}, ${dayLabel(date)}. Cannot undo.`
      ) : (
        <>
          Undo{" "}
          <button type="button" className="act-jump" onClick={() => showBatch(id)}>
            {name}, {dayLabel(date)}
          </button>{" "}
          first{end}
        </>
      )}
    </span>
  </div>
);

export const RunQuestion = ({
  says,
  busy,
  onCancel,
  onConfirm,
}: {
  says: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const cancel = useRef<HTMLButtonElement>(null);
  // In the same commit as the question, so a late focus cannot take it from Confirm.
  useLayoutEffect(() => {
    if (says) cancel.current?.focus();
  }, [says]);
  const onKey = (e: { key: string; repeat: boolean; preventDefault: () => void }) => {
    if (e.repeat && e.key === "Enter") e.preventDefault();
    if (e.key === "Escape" && !busy) onCancel();
  };
  return (
    <div className="act-ask confirm">
      <span role="status">{says}</span>
      <span className="act-ask-actions">
        <button
          type="button"
          className="btn"
          ref={cancel}
          onKeyDown={onKey}
          aria-disabled={busy}
          onClick={() => busy || onCancel()}
        >
          Cancel
        </button>
        <Button
          className="danger"
          onMouseDown={(e) => e.detail > 1 && e.preventDefault()}
          onKeyDown={onKey}
          aria-disabled={busy}
          onClick={(e) => busy || e.detail > 1 || onConfirm()}
        >
          Confirm undo
        </Button>
      </span>
    </div>
  );
};
