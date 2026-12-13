import {
  type Account,
  accountDisplayName,
  type Category,
  cleanMerchant,
  formatSigned,
  matchesRule,
  type Rule,
  type Tag,
  type Transaction,
} from "@finances/core";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { MoneyField } from "../../components/MoneyField.tsx";
import { Select } from "../../components/Select.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { useEditors } from "../../hooks/useEditors.ts";
import { shortDate } from "../../lib/dates.ts";
import { rowTitle } from "../../lib/merchant.ts";
import {
  type AmountOp,
  criteriaFromDraft,
  draftFromRule,
  emptyDraft,
  type RuleDraft,
  ruleFromDraft,
} from "../../lib/ruleDraft.ts";

const PREVIEW_LIMIT = 6;

const AMOUNT_OPS: { value: AmountOp; label: string }[] = [
  { value: "any", label: "Any amount" },
  { value: "gt", label: "Over" },
  { value: "lt", label: "Under" },
  { value: "between", label: "Between" },
  { value: "eq", label: "Exactly" },
];

interface Props {
  rule: Rule | null;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  transactions: Transaction[];
  onSave: (body: Omit<Rule, "id">) => Promise<boolean>;
  onDelete: () => void;
  onClose: () => void;
}

export const RuleEditor = ({
  rule,
  accounts,
  categories,
  tags,
  transactions,
  onSave,
  onDelete,
  onClose,
}: Props) => {
  const { createTag } = useEditors();
  const [draft, setDraft] = useState<RuleDraft>(() => (rule ? draftFromRule(rule) : emptyDraft()));
  const set = (patch: Partial<RuleDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const body = ruleFromDraft(draft);
  const criteria = criteriaFromDraft(draft);
  const matched = criteria
    ? transactions.filter((t) => matchesRule({ id: "draft", criteria, actions: {} }, t))
    : [];
  const accountName = (id: string) => {
    const account = accounts.find((a) => a.id === id);
    return account ? accountDisplayName(account) : id;
  };
  const categoryOptions = categories
    .filter((c) => !c.disabled)
    .map((c) => ({ value: c.id, label: c.name }));
  const accountValue = draft.accountIds.length > 1 ? "many" : (draft.accountIds[0] ?? "");
  const accountOptions = [
    { value: "", label: "Any account" },
    ...(draft.accountIds.length > 1
      ? [{ value: "many", label: `${draft.accountIds.length} accounts` }]
      : []),
    ...accounts.map((a) => ({ value: a.id, label: accountDisplayName(a) })),
  ];
  const toggleTag = (id: string) =>
    set({
      tagIds: draft.tagIds.includes(id)
        ? draft.tagIds.filter((t) => t !== id)
        : [...draft.tagIds, id],
    });
  const [newTag, setNewTag] = useState("");
  const addTag = async () => {
    const name = newTag.trim();
    if (!name) return;
    const existing = tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const tag = existing ?? (await createTag(name));
    if (!draft.tagIds.includes(tag.id)) set({ tagIds: [...draft.tagIds, tag.id] });
    setNewTag("");
  };
  const title = rule ? "Edit rule" : "New rule";

  return (
    <aside className="rules-editor" aria-label={title}>
      <h2>{title}</h2>
      <h3>When</h3>
      <div className="rule-fields">
        <Select
          label="Merchant match"
          value={draft.merchantOp}
          options={[
            { value: "eq", label: "is" },
            { value: "contains", label: "contains" },
          ]}
          onChange={(merchantOp) => set({ merchantOp: merchantOp as "eq" | "contains" })}
        />
        <label className="field">
          Merchant
          <input value={draft.merchant} onChange={(e) => set({ merchant: e.target.value })} />
        </label>
        <Select
          label="Amount"
          value={draft.amountOp}
          options={AMOUNT_OPS}
          onChange={(amountOp) => set({ amountOp: amountOp as AmountOp })}
        />
        {draft.amountOp === "any" ? null : (
          <MoneyField
            label={draft.amountOp === "between" ? "From" : "Value"}
            value={draft.from}
            onChange={(from) => set({ from })}
          />
        )}
        {draft.amountOp === "between" ? (
          <MoneyField label="To" value={draft.to} onChange={(to) => set({ to })} />
        ) : null}
        <Select
          label="Account"
          value={accountValue}
          options={accountOptions}
          onChange={(id) => id !== "many" && set({ accountIds: id ? [id] : [] })}
        />
      </div>
      <h3>Then</h3>
      <div className="rule-fields">
        <Select
          label="Category"
          value={draft.categoryId}
          options={[{ value: "", label: "No change" }, ...categoryOptions]}
          onChange={(categoryId) => set({ categoryId })}
        />
        <label className="field">
          Rename merchant
          <input value={draft.rename} onChange={(e) => set({ rename: e.target.value })} />
        </label>
        <Select
          label="Payback for"
          value={draft.paybackCategoryId}
          options={[{ value: "", label: "None" }, ...categoryOptions]}
          onChange={(paybackCategoryId) => set({ paybackCategoryId })}
        />
        <label className="check-row">
          <input
            type="checkbox"
            checked={draft.hide}
            onChange={(e) => set({ hide: e.target.checked })}
          />
          Hide from spending
        </label>
      </div>
      <div className="field">
        <span>Tags</span>
        <div className="rule-tags">
          {tags.map((t) => (
            <button
              key={t.id}
              type="button"
              className="chip"
              aria-label={`Tag ${t.name}`}
              aria-pressed={draft.tagIds.includes(t.id)}
              onClick={() => toggleTag(t.id)}
            >
              {t.name}
            </button>
          ))}
          <input
            className="rule-tag-new"
            aria-label="New tag"
            placeholder="New tag"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              addTag();
            }}
          />
          <Button variant="ghost" disabled={!newTag.trim()} onClick={addTag}>
            Add tag
          </Button>
        </div>
      </div>
      <div className="rule-preview">
        <span className="muted small">Matches</span>
        <b className="rule-preview-count">
          {matched.length} {matched.length === 1 ? "transaction" : "transactions"}
        </b>
        {matched.slice(0, PREVIEW_LIMIT).map((t) => (
          <div className="rule-preview-row" key={t.id}>
            <TransactionLink id={t.id}>
              {cleanMerchant(rowTitle(t).title)}
              <small className="muted">
                {shortDate(t.date)}, {accountName(t.accountId)}
              </small>
            </TransactionLink>
            <span className="num">{formatSigned(t.amountCents)}</span>
          </div>
        ))}
      </div>
      <div className="actions">
        <Button
          variant="primary"
          disabled={!body}
          onClick={async () => body && (await onSave(body)) && onClose()}
        >
          Save
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {rule ? (
          <Button variant="ghost" className="rule-delete" onClick={onDelete}>
            Delete rule
          </Button>
        ) : null}
      </div>
    </aside>
  );
};
