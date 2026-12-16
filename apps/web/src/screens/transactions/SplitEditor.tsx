import type { Category, SplitLine } from "@finances/core";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Select } from "../../components/Select.tsx";
import { exactCents } from "../../lib/format.ts";
import { type DraftLine, draftFrom, settleDraft } from "../../lib/splitDraft.ts";

const MAX_LINES = 20;

export const SplitEditor = ({
  amountCents,
  categoryId,
  saved,
  categories,
  onSave,
  onCancel,
}: {
  amountCents: number;
  categoryId: string | null;
  saved: SplitLine[];
  categories: Category[];
  onSave: (lines: SplitLine[]) => void;
  onCancel: () => void;
}) => {
  const [draft, setDraft] = useState<DraftLine[]>(() => draftFrom(amountCents, categoryId, saved));
  const { lastCents, overCents, lines } = settleDraft(amountCents, draft);
  const options = [
    { value: "", label: "Uncategorized" },
    ...categories
      .filter((c) => !c.disabled)
      .map((c) => ({ value: c.id, label: c.name, hint: c.group })),
  ];
  const set = (i: number, line: Partial<DraftLine>) =>
    setDraft(draft.map((d, j) => (j === i ? { ...d, ...line } : d)));
  const remove = (i: number) => setDraft(draft.filter((_, j) => j !== i));
  const add = () => setDraft([...draft, { categoryId: null, text: "" }]);

  return (
    <div className="split-editor" data-split-editor>
      {draft.map((d, i) => {
        const last = i === draft.length - 1;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity beyond their place
          <div className="split-line" key={i}>
            <Select
              label={`Line ${i + 1} category`}
              value={d.categoryId ?? ""}
              placeholder="Uncategorized"
              options={options}
              onChange={(v) => set(i, { categoryId: v || null })}
            />
            {last ? (
              <span className={`num split-rest ${lastCents > 0 ? "" : "caution"}`}>
                {overCents ? `${exactCents(overCents)} over` : exactCents(lastCents)}
              </span>
            ) : (
              <input
                className="split-amount num"
                inputMode="decimal"
                aria-label={`Line ${i + 1} amount`}
                value={d.text}
                onChange={(e) => set(i, { text: e.target.value })}
              />
            )}
            {draft.length > 2 ? (
              <button
                type="button"
                className="btn ghost icon-only"
                aria-label={`Remove line ${i + 1}`}
                onClick={() => remove(i)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        );
      })}
      <div className="row-between">
        <button
          type="button"
          className="btn ghost"
          onClick={add}
          disabled={draft.length >= MAX_LINES}
        >
          <Plus size={14} aria-hidden="true" />
          Add line
        </button>
        <span className="split-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!lines}
            onClick={() => lines && onSave(lines)}
          >
            Save split
          </button>
        </span>
      </div>
    </div>
  );
};
