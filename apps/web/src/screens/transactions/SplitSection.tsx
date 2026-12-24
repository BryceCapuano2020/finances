import { apportionShown, type Category, type SplitLine } from "@finances/core";
import { formatCents, signed, viewOptions } from "../../lib/format.ts";
import { SplitEditor } from "./SplitEditor.tsx";

export const SplitSection = ({
  amountCents,
  categoryId,
  lines,
  categories,
  editing,
  onEdit,
  onCancel,
  onSave,
}: {
  amountCents: number;
  categoryId: string | null;
  lines: SplitLine[];
  categories: Category[];
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onCancel: () => void;
  onSave: (lines: SplitLine[]) => void;
}) => {
  if (editing)
    return (
      <SplitEditor
        amountCents={amountCents}
        categoryId={categoryId}
        saved={lines}
        categories={categories}
        onSave={(next) => {
          onEdit(false);
          onSave(next);
        }}
        onCancel={onCancel}
      />
    );
  if (!lines.length) return null;
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const shown = apportionShown(
    lines.map((l) => l.amountCents),
    viewOptions().whole,
  );
  return (
    <div className="split-lines" data-split-lines>
      <span className="label">Split</span>
      {lines.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity beyond their place
        <div className="row-between" key={i}>
          <span>
            {l.categoryId ? (names.get(l.categoryId) ?? "Uncategorized") : "Uncategorized"}
          </span>
          <span className="num">{signed(shown[i] ?? l.amountCents, formatCents)}</span>
        </div>
      ))}
      <span className="split-actions">
        <button type="button" className="btn ghost" onClick={() => onEdit(true)}>
          Edit split
        </button>
        <button type="button" className="btn ghost" onClick={() => onSave([])}>
          Remove split
        </button>
      </span>
    </div>
  );
};
