import { type BudgetLine, type Category, formatDollars, type IsoMonth } from "@finances/core";
import { useState } from "react";
import { Card } from "../../components/ui.tsx";
import { PlannedCell } from "./PlannedCell.tsx";

export const SuggestBudget = ({
  month,
  suggested,
  categories,
  onSave,
  onCopy,
}: {
  month: IsoMonth;
  suggested: BudgetLine[];
  categories: Category[];
  onSave: (lines: BudgetLine[]) => void;
  onCopy?: (() => void) | undefined;
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(suggested);
  const names = new Map(categories.map((c) => [c.id, c.name]));

  if (!open) {
    return (
      <div className="suggest-offer">
        <p className="muted">This month has no budget yet.</p>
        <button
          type="button"
          className="btn primary"
          disabled={suggested.length === 0}
          onClick={() => {
            setDraft(suggested);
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
        {suggested.length === 0 ? (
          <span className="muted small">Not enough history to suggest one.</span>
        ) : null}
      </div>
    );
  }
  return (
    <Card
      title="Suggested budget"
      aside={
        <span className="num muted small">
          {formatDollars(draft.reduce((s, l) => s + l.plannedCents, 0))} planned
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
          {draft.map((l) => (
            <tr key={l.categoryId}>
              <th scope="row">{names.get(l.categoryId) ?? l.categoryId}</th>
              <td className="num r">
                <PlannedCell
                  name={`${names.get(l.categoryId) ?? l.categoryId} suggestion`}
                  cents={l.plannedCents}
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
          onClick={() => onSave(draft.map((l) => ({ ...l, month })))}
        >
          Save budget
        </button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </Card>
  );
};
