import { type Category, formatCents, type Transaction } from "@finances/core";
import { useState } from "react";
import { ApiError } from "../../api.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { fullDate } from "../../lib/dates.ts";
import { buildPatch, type TxPatch } from "../../lib/transactionPatch.ts";
import { RuleOffer } from "./RuleOffer.tsx";

export const Panel = ({
  tx,
  categories,
  onSave,
  onClose,
}: {
  tx: Transaction;
  categories: Category[];
  onSave: (patch: TxPatch) => Promise<void>;
  onClose: () => void;
}) => {
  const [categoryId, setCategoryId] = useState(tx.categoryId ?? "");
  const [notes, setNotes] = useState(tx.notes);
  const [reviewed, setReviewed] = useState(tx.reviewed);
  const [error, setError] = useState("");
  const groups = [...new Set(categories.map((c) => c.group))];

  const save = async () => {
    try {
      const patch = buildPatch(
        { categoryId: tx.categoryId, notes: tx.notes, reviewed: tx.reviewed },
        { categoryId, notes, reviewed },
      );
      if (Object.keys(patch).length > 0) await onSave(patch);
      onClose();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? "This transaction no longer exists."
          : "Could not save. Try again.",
      );
    }
  };

  return (
    <aside className="panel" aria-label="Transaction details">
      <div className="row-between">
        <h2>{tx.merchant}</h2>
        <button type="button" className="btn ghost" aria-label="Close details" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="num panel-amount">{formatCents(tx.amountCents)}</div>
      <div className="muted small">
        {fullDate(tx.date)} {tx.pending ? "Pending" : ""}
      </div>
      <div className="muted small">{tx.rawDescription}</div>
      <label className="field">
        Category
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Uncategorized</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {categories
                .filter((c) => c.group === g && !c.disabled)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {categoryId ? (
        <RuleOffer
          tx={tx}
          categoryId={categoryId}
          categoryName={categories.find((c) => c.id === categoryId)?.name ?? ""}
        />
      ) : null}
      <label className="field">
        Notes
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />{" "}
        Reviewed
      </label>
      <ErrorText message={error} />
      <button type="button" className="btn primary" onClick={save}>
        Save
      </button>
    </aside>
  );
};
