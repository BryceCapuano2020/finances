import { type Category, formatCents, type Tag } from "@finances/core";
import { useState } from "react";
import { ApiError } from "../../api.ts";
import { Drawer } from "../../components/Drawer.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { Select } from "../../components/Select.tsx";
import { useData } from "../../data.tsx";
import { fullDate, shortDate } from "../../lib/dates.ts";
import { displayName, type Transaction } from "../../lib/merchant.ts";
import type { NetCost } from "../../lib/paybacks.ts";
import { buildPatch, type TxPatch } from "../../lib/transactionPatch.ts";
import { RuleOffer } from "./RuleOffer.tsx";
import { TagEditor } from "./TagEditor.tsx";
import { useRowTitle } from "./TxTitle.tsx";

export const Panel = ({
  tx,
  categories,
  tags,
  net,
  charges,
  paybackChargeId,
  onSetPayback,
  onSetTags,
  onCreateTag,
  onSave,
  onClose,
}: {
  tx: Transaction;
  categories: Category[];
  tags: Tag[];
  net: NetCost | null;
  charges: Transaction[];
  paybackChargeId: string;
  onSetPayback: (chargeId: string | null) => Promise<void>;
  onSetTags: (tagIds: string[]) => Promise<void>;
  onCreateTag: (name: string) => Promise<Tag>;
  onSave: (patch: TxPatch) => Promise<void>;
  onClose: () => void;
}) => {
  const [categoryId, setCategoryId] = useState(tx.categoryId ?? "");
  const [notes, setNotes] = useState(tx.notes);
  const [reviewed, setReviewed] = useState(tx.reviewed);
  const [error, setError] = useState("");
  const { title } = useRowTitle(tx);
  const { allAccounts } = useData();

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
    <Drawer label="Transaction details" onClose={onClose}>
      <div className="row-between">
        <h2>{title}</h2>
        <button type="button" className="btn ghost" aria-label="Close details" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="num panel-amount">{formatCents(tx.amountCents)}</div>
      <div className="muted small">
        {fullDate(tx.date)} {tx.pending ? "Pending" : ""}
      </div>
      <div className="muted small">{tx.rawDescription}</div>
      <Select
        label="Category"
        value={categoryId}
        placeholder="Uncategorized"
        options={[
          { value: "", label: "Uncategorized" },
          ...categories
            .filter((c) => !c.disabled)
            .map((c) => ({ value: c.id, label: c.name, hint: c.group })),
        ]}
        onChange={setCategoryId}
      />
      {categoryId ? (
        <RuleOffer
          tx={tx}
          categoryId={categoryId}
          categoryName={categories.find((c) => c.id === categoryId)?.name ?? ""}
        />
      ) : null}
      {tx.amountCents > 0 ? (
        <Select
          label="Payback"
          value={paybackChargeId}
          placeholder="None"
          options={[
            { value: "", label: "None" },
            ...charges.map((c) => ({
              value: c.id,
              label: displayName(c, allAccounts),
              hint: `${shortDate(c.date)} ${formatCents(Math.abs(c.amountCents))}`,
            })),
          ]}
          onChange={(id) =>
            onSetPayback(id || null).catch(() => setError("Could not link. Try again."))
          }
        />
      ) : null}
      <TagEditor tx={tx} tags={tags} onSet={onSetTags} onCreate={onCreateTag} />
      {net ? (
        <details className="net-cost">
          <summary>
            Net cost <span className="num">{formatCents(net.netCents)}</span>
            <span className="details-link">Details</span>
          </summary>
          <div className="muted small num">
            Gross {formatCents(net.grossCents)}, paid back {formatCents(net.paybackCents)}
          </div>
        </details>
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
    </Drawer>
  );
};
