import {
  type Category,
  deletionEffects,
  type NetCost,
  type SplitLine,
  type Tag,
  withSignOf,
} from "@finances/core";
import { ArrowUpRight, CalendarPlus, Split, Workflow, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError } from "../../api.ts";
import { Drawer } from "../../components/Drawer.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { Reveal } from "../../components/Reveal.tsx";
import { Select } from "../../components/Select.tsx";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { useDeleteTransaction } from "../../hooks/useDeleteTransaction.ts";
import { useOpenObject } from "../../hooks/useOpenObject.ts";
import { useToastAfterSave } from "../../hooks/useToastAfterSave.ts";
import { shortDay } from "../../lib/dates.ts";
import { formatCents } from "../../lib/format.ts";
import { ruleHref } from "../../lib/hashRoute.ts";
import { displayName, neverPosted, type Transaction } from "../../lib/merchant.ts";
import { centsToInput, parsePlanned } from "../../lib/moneyInput.ts";
import { merchantTarget } from "../../lib/objectData.ts";
import { transferIds } from "../../lib/paybacks.ts";
import { categoryRule } from "../../lib/ruleSource.ts";
import { whenView } from "../../lib/ruleView.ts";
import {
  categoryUndo,
  editableMerchant,
  type LinesEdit,
  rowEntry,
  type TxPatch,
} from "../../lib/transactionPatch.ts";
import { txAmount } from "../../lib/txAmount.ts";
import { sortCategories } from "../categories/model.ts";
import { DateField } from "./DateField.tsx";
import { PanelSource } from "./PanelSource.tsx";
import { PanelToggles } from "./PanelToggles.tsx";
import { RenameOffer } from "./RenameOffer.tsx";
import { RuleOffer } from "./RuleOffer.tsx";
import { SplitSection } from "./SplitSection.tsx";
import { TagEditor } from "./TagEditor.tsx";
import "./transactions.css";
import { NOT_SAVED_TRY_AGAIN, TRANSACTION_NOT_FOUND } from "../../lib/copy.ts";
import { usePersonTarget, useRowTitle } from "./TxTitle.tsx";
import { useDraft } from "./useDraft.ts";

export const PENDING_GONE = "This pending charge has posted or been removed.";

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
  onRenameAll,
  onSetRecurring,
  onAddBill,
  onEditLines,
  onToggleReviewed,
  onDeleting,
  onGone,
  onClose,
}: {
  tx: Transaction;
  categories: Category[];
  tags: Tag[];
  net: NetCost | null;
  charges: Transaction[];
  paybackChargeId: string;
  onSetPayback: (chargeId: string | null) => Promise<void>;
  onSetTags: (txId: string, tagIds: string[]) => Promise<void>;
  onCreateTag: (name: string) => Promise<Tag>;
  onSave: (patch: TxPatch) => Promise<void>;
  onRenameAll: (from: string, to: string) => Promise<() => Promise<void>>;
  onSetRecurring: (streamId: string, on: boolean) => Promise<void>;
  onAddBill: (tx: Transaction) => Promise<void>;
  onEditLines: (change: LinesEdit) => Promise<void>;
  onToggleReviewed?: (reviewed: boolean) => unknown;
  onDeleting?: () => void;
  onGone?: () => void;
  onClose: (byMouse: boolean) => void;
}) => {
  const toast = useToast();
  const announce = useToastAfterSave();
  const deleteRow = useDeleteTransaction();
  const { allAccounts, snapshot, today } = useData();
  const merchant = editableMerchant(tx);
  const [notes, setNotes] = useDraft(tx.notes, tx.id);
  const [name, setName] = useDraft(merchant, tx.id);
  const [date, setDate] = useDraft(tx.date, tx.id);
  const [renamedFrom, setRenamedFrom] = useState("");
  const [amountText, setAmountText] = useState(centsToInput(Math.abs(tx.amountCents)));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [splitting, setSplitting] = useState(false);
  const splitButton = useRef<HTMLButtonElement>(null);
  // The category id just picked. The rule offer waits until the row carries it, so it never names the old category while the save is in flight.
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState("");
  // What was last sent per field, so a close after a blur or Close does not send it twice.
  const sent = useRef<TxPatch>({});
  const [shownId, setShownId] = useState(tx.id);
  if (shownId !== tx.id) {
    setShownId(tx.id);
    sent.current = {};
    setRenamedFrom("");
    setAmountText(centsToInput(Math.abs(tx.amountCents)));
    setAmountError(null);
    setSplitting(false);
    setPicked(null);
    setError("");
  }
  const { title, venmo } = useRowTitle(tx);
  const person = usePersonTarget(tx);
  const openObject = useOpenObject();
  const deleted = useRef(false);
  const saved: typeof toast.show = (...args) => (deleted.current ? 0 : toast.show(...args));
  const category = categories.find((c) => c.id === tx.categoryId);
  const source = categoryRule(snapshot.rules, tx);
  const amount = txAmount(tx, category, transferIds(snapshot.transferPairs).has(tx.id));
  const stream = rowEntry(snapshot, tx);
  const unposted = neverPosted(snapshot, tx);
  const canAddBill =
    !unposted &&
    tx.amountCents < 0 &&
    category?.kind === "expense" &&
    (!stream || stream.state === "dismissed");
  const canPayback =
    tx.amountCents > 0 && category?.kind !== "income" && category?.kind !== "transfer";

  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const goneText = (e: unknown) => {
    if (!(e instanceof ApiError) || e.status !== 404) return null;
    onGone?.();
    return tx.pending ? `Not saved. ${PENDING_GONE}` : TRANSACTION_NOT_FOUND;
  };
  const fail = (e: unknown) => {
    const gone = goneText(e);
    const message = gone ?? NOT_SAVED_TRY_AGAIN;
    if (open.current) setError(message);
    if (gone || !open.current) toast.refuse(message);
  };

  const draftPatch = (): TxPatch => {
    const trimmed = name.trim();
    const patch: TxPatch = {
      ...(notes === tx.notes ? {} : { notes }),
      ...(trimmed !== "" && trimmed !== merchant ? { merchant: trimmed } : {}),
      ...(date && date <= today && date !== tx.date ? { date } : {}),
    };
    for (const key of Object.keys(patch) as (keyof TxPatch)[])
      if (sent.current[key] === patch[key]) delete patch[key];
    return patch;
  };
  const send = async (patch: TxPatch) => {
    const before = sent.current;
    sent.current = { ...before, ...patch };
    try {
      await onSave(patch);
    } catch (e) {
      sent.current = before;
      throw e;
    }
  };
  const saveDrafts = async () => {
    if (name.trim() === "") setName(merchant);
    const patch = draftPatch();
    if (!Object.keys(patch).length) return;
    if ("merchant" in patch) setRenamedFrom(renamedFrom || merchant);
    await send(patch);
  };
  // Back, a link or a row change unmounts the panel without a blur, so flush then.
  const flush = useRef(() => {});
  flush.current = () => {
    const patch = draftPatch();
    if (Object.keys(patch).length)
      send(patch).catch((e) => toast.refuse(goneText(e) ?? "Not saved. Reopen and retry"));
  };
  useEffect(() => () => flush.current(), []);
  const saveOnBlur = () => saveDrafts().catch(fail);
  const saveOnEnter = (e: { key: string; currentTarget: HTMLInputElement }) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };
  const closeSaving = (byMouse = false) => saveDrafts().then(() => onClose(byMouse), fail);

  const goesWithIt = deletionEffects(snapshot, tx);
  const remove = () => {
    deleted.current = true;
    flush.current();
    onDeleting?.();
    deleteRow(tx.id, title);
    onClose(false);
  };

  const renameAll = () => {
    const from = renamedFrom;
    setRenamedFrom("");
    const undo = onRenameAll(from, merchant);
    undo.catch(fail);
    toast.show("Merchant renamed", {
      label: "Undo",
      run: () => undo.then((run) => run()).catch(fail),
    });
  };

  const manual = allAccounts.find((a) => a.id === tx.accountId)?.source === "manual";
  const lines = tx.splits ?? [];
  const editLines = (change: LinesEdit) => onEditLines(change).catch(fail);
  const saveAmount = () => {
    const parsed = parsePlanned(amountText);
    if (!parsed.ok) return setAmountError(parsed.error);
    setAmountError(null);
    const signed = parsed.cents ? withSignOf(tx.amountCents, parsed.cents) : null;
    if (signed === null || signed === tx.amountCents) return;
    editLines({ amountCents: signed });
  };

  const saveLines = (next: SplitLine[]) => {
    const before = lines;
    onEditLines({ lines: next }).then(
      () =>
        saved(next.length ? "Split saved" : "Split removed", {
          label: "Undo",
          run: () => onEditLines({ lines: before }).catch(fail),
          focus: `[data-tx-id="${tx.id}"] .tx-main`,
        }),
      fail,
    );
  };

  const toggleSpending = (hidden: boolean) => {
    const id = toast.show(`${hidden ? "Excluded" : "Included"} ${title}`, {
      label: "Undo",
      run: () => onSave({ countAsSpending: unposted ? null : hidden }).catch(fail),
    });
    return onSave({ countAsSpending: !hidden }).catch((e) => {
      toast.dismiss(id);
      fail(e);
    });
  };

  const toggleReviewed = (reviewed: boolean) => {
    if (onToggleReviewed) return onToggleReviewed(reviewed);
    if (!reviewed) return onSave({ reviewed }).catch(fail);
    return announce(
      () => Promise.resolve(onSave({ reviewed })).then(() => !deleted.current),
      "Marked reviewed",
      { label: "Undo", run: () => onSave({ reviewed: false }).catch(fail) },
      fail,
    );
  };

  const pickCategory = (value: string) => {
    const before = categoryUndo(tx);
    setError("");
    setPicked(value);
    onSave({ categoryId: value || null }).then(
      () =>
        saved("Category saved", {
          label: "Undo",
          run: () => {
            setPicked(null);
            return onSave(before).catch(fail);
          },
          focus: `[data-tx-id="${tx.id}"] .tx-main`,
        }),
      (e) => {
        setPicked(null);
        fail(e);
      },
    );
  };

  return (
    <Drawer label="Transaction details" onClose={(byMouse) => closeSaving(byMouse)}>
      <div className="row-between">
        <h2>
          {venmo && !person ? (
            <span className="panel-title">{title}</span>
          ) : (
            <button
              type="button"
              className="obj-link"
              {...(person ? { "data-open-person": true } : { "data-open-merchant": true })}
              onClick={() => openObject(person ?? merchantTarget(tx), "tx")}
            >
              <span className="panel-title">{title}</span>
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
      {unposted ? (
        <span className="tag quiet">Never posted</span>
      ) : tx.pending ? (
        <span className="tag">Pending</span>
      ) : null}
      <PanelSource tx={tx} />
      <div className="panel-fields">
        <label className="field">
          Merchant
          <input
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveOnBlur}
            onKeyDown={saveOnEnter}
          />
        </label>
        <DateField value={date} max={today} onChange={setDate} onDone={saveOnBlur} />
      </div>
      {manual ? (
        <label className="field">
          Amount
          {amountError ? (
            <span className="field-error" role="alert">
              {amountError}
            </span>
          ) : null}
          <input
            className="num"
            inputMode="decimal"
            value={amountText}
            aria-invalid={amountError !== null}
            onChange={(e) => {
              setAmountError(null);
              setAmountText(e.target.value);
            }}
            onBlur={saveAmount}
            onKeyDown={saveOnEnter}
          />
        </label>
      ) : null}
      <Reveal open={renamedFrom !== "" && renamedFrom !== merchant}>
        {renamedFrom ? (
          <RenameOffer from={renamedFrom} to={merchant} exceptId={tx.id} onRename={renameAll} />
        ) : null}
      </Reveal>
      <div className="panel-fields even">
        {lines.length || splitting ? null : (
          <Select
            label="Category"
            value={tx.categoryId ?? ""}
            placeholder="Uncategorized"
            options={[
              { value: "", label: "Uncategorized" },
              ...sortCategories(categories)
                .filter((c) => !c.disabled || c.id === tx.categoryId)
                .map((c) => ({ value: c.id, label: c.name, hint: c.group })),
            ]}
            onChange={pickCategory}
          />
        )}
        {lines.length ? null : (
          <button
            type="button"
            ref={splitButton}
            className="btn ghost icon-only split-open"
            aria-label="Split"
            aria-expanded={splitting}
            title="Split"
            onClick={() => setSplitting(!splitting)}
          >
            <Split size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <SplitSection
        amountCents={tx.amountCents}
        categoryId={tx.categoryId}
        lines={lines}
        categories={categories}
        editing={splitting}
        onEdit={setSplitting}
        onCancel={() => {
          flushSync(() => setSplitting(false));
          splitButton.current?.focus();
        }}
        onSave={saveLines}
      />
      {source && !lines.length ? (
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
                hint: `${shortDay(c.date, today)} ${formatCents(Math.abs(c.amountCents))}`,
              })),
          ]}
          onChange={(id) => {
            const before = paybackChargeId || null;
            onSetPayback(id || null).then(
              () =>
                saved(id ? "Payback linked" : "Payback removed", {
                  label: "Undo",
                  run: () => onSetPayback(before).catch(fail),
                }),
              () => setError("Not linked. Try again"),
            );
          }}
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
          onBlur={saveOnBlur}
        />
      </label>
      <PanelToggles
        toggles={[
          { label: "Reviewed", on: tx.reviewed, set: toggleReviewed },
          {
            label: "Exclude from reports",
            on: unposted || tx.countAsSpending === false,
            set: toggleSpending,
          },
          ...(stream
            ? [
                {
                  label: "Recurring",
                  on: stream.state !== "dismissed",
                  set: (on: boolean) => onSetRecurring(stream.id, on).catch(fail),
                },
              ]
            : []),
        ]}
        rowEnd={
          <button
            type="button"
            className="btn ghost panel-delete"
            data-delete
            aria-describedby={goesWithIt.length ? "delete-effects" : undefined}
            onClick={remove}
          >
            Delete
          </button>
        }
      />
      {canAddBill || goesWithIt.length ? (
        <div className="row-between">
          {canAddBill ? (
            <button
              type="button"
              className="btn ghost"
              data-add-bill
              onClick={() => onAddBill(tx).then(() => saved("Bill added"), fail)}
            >
              <CalendarPlus size={16} strokeWidth={1.75} aria-hidden="true" />
              Add bill
            </button>
          ) : null}
          {goesWithIt.length ? (
            <span className="muted small" id="delete-effects">
              Delete also removes {goesWithIt.join(", ")}
            </span>
          ) : null}
        </div>
      ) : null}
      <ErrorText message={error} />
      <Reveal open={picked !== null && category !== undefined && category.id === picked}>
        {category ? (
          <RuleOffer tx={tx} categoryId={category.id} categoryName={category.name} />
        ) : null}
      </Reveal>
    </Drawer>
  );
};
