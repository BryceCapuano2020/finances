import type { BudgetLine, Category, IsoMonth } from "@finances/core";
import { useEffect, useRef, useState } from "react";
import { Card } from "../../components/ui.tsx";
import { plannedTotalCents } from "../../lib/budget.ts";
import { formatDollars } from "../../lib/format.ts";
import { PlannedCell } from "./PlannedCell.tsx";

const wholeDollars = (line: BudgetLine): BudgetLine => ({
  ...line,
  plannedCents: Math.round(line.plannedCents / 100) * 100,
});

export const SuggestBudget = ({
  month,
  suggested,
  typed,
  categories,
  onSave,
  onCopy,
  onOpenChange,
}: {
  month: IsoMonth;
  suggested: BudgetLine[];
  typed: BudgetLine[];
  categories: Category[];
  onSave: (lines: BudgetLine[]) => void;
  onCopy?: (() => void) | undefined;
  onOpenChange: (open: boolean) => void;
}) => {
  const [open, setOpenState] = useState(false);
  const [draft, setDraft] = useState(suggested);
  const offer = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    if (!open && cancelled.current) {
      cancelled.current = false;
      offer.current?.focus();
    }
  }, [open]);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange(next);
  };
  const names = new Map(categories.map((c) => [c.id, c.name]));

  if (!open) {
    return (
      <div className="suggest-offer">
        <button
          ref={offer}
          type="button"
          className="btn primary"
          disabled={suggested.length === 0}
          onClick={() => {
            setDraft(suggested.map(wholeDollars));
            setOpen(true);
          }}
        >
          Suggest a budget
        </button>
        {onCopy ? (
          <button type="button" className="btn" onClick={onCopy}>
            Copy last month
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <Card
      title="Suggested budget"
      aside={
        <span className="num muted small">
          {formatDollars(plannedTotalCents(typed, draft))} planned
        </span>
      }
      flush
    >
      <table className="t">
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col" className="r">
              Planned
            </th>
          </tr>
        </thead>
        <tbody>
          {draft.map((l, i) => (
            <tr key={l.categoryId}>
              <th scope="row">{names.get(l.categoryId) ?? l.categoryId}</th>
              <td className="num r">
                <PlannedCell
                  name={`${names.get(l.categoryId) ?? l.categoryId} suggestion`}
                  cents={l.plannedCents}
                  focusOnMount={i === 0}
                  onSave={(cents) =>
                    setDraft(
                      draft.map((x) =>
                        x.categoryId === l.categoryId ? { ...x, plannedCents: cents } : x,
                      ),
                    )
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions pad">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            onSave(draft.map((l) => ({ ...l, month })));
            setOpen(false);
          }}
        >
          Save budget
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            cancelled.current = true;
            setOpen(false);
          }}
        >
          Cancel
        </button>
      </div>
    </Card>
  );
};
