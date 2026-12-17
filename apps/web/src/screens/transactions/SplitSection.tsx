import type { Category, SplitLine } from "@finances/core";
import { formatCents, rowsShown, signed } from "../../lib/format.ts";
import { SplitEditor } from "./SplitEditor.tsx";

export const SplitSection = ({
  amountCents,
  categoryId,
  lines,
  categories,
  editing,
  onEdit,
  onSave,
}: {
  amountCents: number;
  categoryId: string | null;
  lines: SplitLine[];
  categories: Category[];
  editing: boolean;
  onEdit: (editing: boolean) => void;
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
        onCancel={() => onEdit(false)}
      />
    );
  if (!lines.length) return null;
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const shown = rowsShown(lines.map((l) => l.amountCents));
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
