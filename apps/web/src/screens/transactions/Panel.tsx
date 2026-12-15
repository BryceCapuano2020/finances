import type { Category, Tag } from "@finances/core";
import { ArrowUpRight, Workflow, X } from "lucide-react";
import { useState } from "react";
import { ApiError } from "../../api.ts";
import { Drawer } from "../../components/Drawer.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { Reveal } from "../../components/Reveal.tsx";
import { Select } from "../../components/Select.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useOpenObject } from "../../hooks/useOpenObject.ts";
import { fullDate, shortDate } from "../../lib/dates.ts";
import { formatCents } from "../../lib/format.ts";
import { ruleHref } from "../../lib/hashRoute.ts";
import { displayName, type Transaction } from "../../lib/merchant.ts";
import { merchantTarget } from "../../lib/objectData.ts";
import type { NetCost } from "../../lib/paybacks.ts";
import { categoryRule } from "../../lib/ruleSource.ts";
import { whenView } from "../../lib/ruleView.ts";
import type { TxPatch } from "../../lib/transactionPatch.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { CheckMark } from "./CheckMark.tsx";
import { RuleOffer } from "./RuleOffer.tsx";
import { TagEditor } from "./TagEditor.tsx";
import "./transactions.css";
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
  onToggleReviewed,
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
  onToggleReviewed?: (reviewed: boolean) => unknown;
  onClose: (byMouse: boolean) => void;
}) => {
  const toast = useToast();
  const { allAccounts, snapshot } = useData();
  const [notes, setNotes] = useState(tx.notes);
  const [picked, setPicked] = useState(false);
  const [error, setError] = useState("");
  const [shownId, setShownId] = useState(tx.id);
  if (shownId !== tx.id) {
    setShownId(tx.id);
    setNotes(tx.notes);
    setPicked(false);
    setError("");
  }
  const { title, venmo } = useRowTitle(tx);
  const openObject = useOpenObject();
  const category = categories.find((c) => c.id === tx.categoryId);
  const source = categoryRule(snapshot.rules, tx);
  const amount = txAmount(tx, category, false);
  const canPayback =
    tx.amountCents > 0 && category?.kind !== "income" && category?.kind !== "transfer";

  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError && e.status === 404
        ? "This transaction no longer exists."
        : "Could not save. Try again.",
    );

  const saveNotes = async () => {
    if (notes !== tx.notes) await onSave({ notes });
  };
  const closeSaving = (byMouse = false) => saveNotes().then(() => onClose(byMouse), fail);

  const toggleReviewed = (reviewed: boolean) => {
    if (onToggleReviewed) return onToggleReviewed(reviewed);
    if (reviewed)
      toast.show("Marked reviewed", {
        label: "Undo",
        run: () => onSave({ reviewed: false }),
      });
    return onSave({ reviewed }).catch(fail);
  };

  const pickCategory = (value: string) => {
    const before = tx.categoryId;
    setError("");
    setPicked(true);
    onSave({ categoryId: value || null }).then(
      () =>
        toast.show("Category saved", {
          label: "Undo",
          run: () => {
            setPicked(false);
            return onSave({ categoryId: before }).catch(fail);
          },
          focus: `[data-tx-id="${tx.id}"] .tx-main`,
        }),
      fail,
    );
  };

  return (
    <Drawer label="Transaction details" onClose={(byMouse) => closeSaving(byMouse)}>
      <div className="row-between">
        <h2>
          {venmo ? (
            title
          ) : (
            <button
              type="button"
              className="obj-link"
              data-open-merchant
              onClick={() => openObject(merchantTarget(tx), "tx")}
            >
              {title}
              <ArrowUpRight className="obj-link-arrow" size={16} aria-hidden="true" />
            </button>
          )}
        </h2>
        <button
          type="button"
          className="btn ghost icon-only"
          aria-label="Close details"
          onClick={(e) => closeSaving(e.detail > 0)}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className={`num panel-amount ${amount.tone}`}>{amount.text}</div>
      <div className="row-between">
        <span className="muted small">{fullDate(tx.date)}</span>
        {tx.pending ? <span className="tag">Pending</span> : null}
      </div>
      <Select
        label="Category"
        value={tx.categoryId ?? ""}
        placeholder="Uncategorized"
        options={[
          { value: "", label: "Uncategorized" },
          ...categories
            .filter((c) => !c.disabled || c.id === tx.categoryId)
            .map((c) => ({ value: c.id, label: c.name, hint: c.group })),
        ]}
        onChange={pickCategory}
      />
      {source ? (
        <a className="panel-rule" href={ruleHref(source.id)} data-rule-source={source.id}>
          <span className="muted small">Set by rule</span>
          <span className="panel-rule-name">
            <Workflow size={14} strokeWidth={1.75} aria-hidden="true" />
            {whenView(source, snapshot.accounts).main}
          </span>
        </a>
      ) : null}
      {canPayback ? (
        <Select
          label="Payback"
          value={paybackChargeId}
          placeholder="None"
          options={[
            { value: "", label: "None" },
            ...charges
              .filter((c) => categories.find((k) => k.id === c.categoryId)?.kind !== "transfer")
              .map((c) => ({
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
      <TagEditor key={tx.id} tx={tx} tags={tags} onSet={onSetTags} onCreate={onCreateTag} />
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
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => saveNotes().catch(fail)}
        />
      </label>
      <button
        type="button"
        className={`check-btn ${tx.reviewed ? "on" : ""}`}
        aria-pressed={tx.reviewed}
        onClick={() => toggleReviewed(!tx.reviewed)}
      >
        <CheckMark on={tx.reviewed} />
        Reviewed
      </button>
      <ErrorText message={error} />
      <Reveal open={picked && category !== undefined}>
        {category ? (
          <RuleOffer tx={tx} categoryId={category.id} categoryName={category.name} />
        ) : null}
      </Reveal>
    </Drawer>
  );
};
