import {
  type Account,
  accountDisplayName,
  type Category,
  formatSigned,
  type Rule,
  type Tag,
} from "@finances/core";
import { X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { MoneyField } from "../../components/MoneyField.tsx";
import { Select } from "../../components/Select.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { shortDate } from "../../lib/dates.ts";
import type { Transaction } from "../../lib/merchant.ts";
import {
  type AmountOp,
  criteriaFromDraft,
  draftFromRule,
  emptyDraft,
  type RuleDraft,
  ruleFromDraft,
} from "../../lib/ruleDraft.ts";
import { ruleMatches } from "../../lib/rules.ts";
import { TxName } from "../transactions/TxTitle.tsx";
import { RuleTags } from "./RuleTags.tsx";

const PREVIEW_LIMIT = 6;

const AMOUNT_OPS: { value: AmountOp; label: string }[] = [
  { value: "gt", label: "Over" },
  { value: "lt", label: "Under" },
  { value: "between", label: "Between" },
  { value: "eq", label: "Exactly" },
];

type Field = "amount" | "account" | "rename" | "payback" | "tags" | "hide";

const CONDITIONS: { value: Field; label: string }[] = [
  { value: "amount", label: "Amount" },
  { value: "account", label: "Account" },
];

const ACTIONS: { value: Field; label: string }[] = [
  { value: "rename", label: "Rename merchant" },
  { value: "payback", label: "Payback for" },
  { value: "tags", label: "Tags" },
  { value: "hide", label: "Hide from spending" },
];

const usedFields = (d: RuleDraft): Set<Field> =>
  new Set<Field>([
    ...(d.amountOp !== "any" ? (["amount"] as const) : []),
    ...(d.accountIds.length ? (["account"] as const) : []),
    ...(d.rename ? (["rename"] as const) : []),
    ...(d.paybackCategoryId ? (["payback"] as const) : []),
    ...(d.tagIds.length ? (["tags"] as const) : []),
    ...(d.hide ? (["hide"] as const) : []),
  ]);

const Removable = ({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove: () => void;
  children: ReactNode;
}) => (
  <div className="rule-field">
    <div className="rule-field-body">{children}</div>
    <button type="button" className="rule-remove" aria-label={`Remove ${label}`} onClick={onRemove}>
      <X size={14} strokeWidth={1.75} />
    </button>
  </div>
);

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
  const [draft, setDraft] = useState<RuleDraft>(() => (rule ? draftFromRule(rule) : emptyDraft()));
  const [shown, setShown] = useState<Set<Field>>(() => usedFields(draft));
  const set = (patch: Partial<RuleDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const body = ruleFromDraft(draft);
  const criteria = criteriaFromDraft(draft);
  const matched = criteria
    ? transactions.filter((t) => ruleMatches({ id: "draft", criteria, actions: {} }, t))
    : [];
  const accountName = (id: string) => {
    const account = accounts.find((a) => a.id === id);
    return account ? accountDisplayName(account) : id;
  };
  const categoryOptions = categories
    .filter((c) => !c.disabled)
    .map((c) => ({ value: c.id, label: c.name }));
  const accountOptions = [
    ...(draft.accountIds.length > 1
      ? [{ value: "many", label: `${draft.accountIds.length} accounts` }]
      : []),
    ...accounts.map((a) => ({ value: a.id, label: accountDisplayName(a) })),
  ];
  const accountValue = draft.accountIds.length > 1 ? "many" : (draft.accountIds[0] ?? "");

  const add = (field: Field) => {
    setShown((s) => new Set(s).add(field));
    if (field === "amount") set({ amountOp: "gt" });
    if (field === "account" && accounts[0]) set({ accountIds: [accounts[0].id] });
    if (field === "payback" && categoryOptions[0])
      set({ paybackCategoryId: categoryOptions[0].value });
    if (field === "hide") set({ hide: true });
  };
  const remove = (field: Field) => {
    setShown((s) => {
      const next = new Set(s);
      next.delete(field);
      return next;
    });
    const cleared: Record<Field, Partial<RuleDraft>> = {
      amount: { amountOp: "any", from: "", to: "" },
      account: { accountIds: [] },
      rename: { rename: "" },
      payback: { paybackCategoryId: "" },
      tags: { tagIds: [] },
      hide: { hide: false },
    };
    set(cleared[field]);
  };
  const addable = (list: { value: Field; label: string }[]) =>
    list.filter((o) => !shown.has(o.value));
  const adder = (label: string, list: { value: Field; label: string }[]) =>
    addable(list).length ? (
      <Select
        label={label}
        value=""
        triggerContent={label}
        options={addable(list)}
        onChange={(v) => add(v as Field)}
        className="rule-add"
      />
    ) : null;
  const title = rule ? "Edit rule" : "New rule";

  return (
    <aside className="rules-editor" aria-label={title}>
      <h2>{title}</h2>
      <h3>When</h3>
      <div className="rule-fields">
        <div className="rule-merchant-row">
          <span>Merchant</span>
          <Select
            label="Merchant match"
            value={draft.merchantOp}
            triggerContent={draft.merchantOp === "eq" ? "is" : "contains"}
            options={[
              { value: "eq", label: "is" },
              { value: "contains", label: "contains" },
            ]}
            onChange={(merchantOp) => set({ merchantOp: merchantOp as "eq" | "contains" })}
          />
          <input
            aria-label="Merchant"
            value={draft.merchant}
            onChange={(e) => set({ merchant: e.target.value })}
          />
        </div>
        {shown.has("amount") ? (
          <Removable label="amount" onRemove={() => remove("amount")}>
            <Select
              label="Amount"
              value={draft.amountOp}
              options={AMOUNT_OPS}
              onChange={(amountOp) => set({ amountOp: amountOp as AmountOp })}
            />
            <MoneyField
              label={draft.amountOp === "between" ? "From" : "Value"}
              value={draft.from}
              onChange={(from) => set({ from })}
            />
            {draft.amountOp === "between" ? (
              <MoneyField label="To" value={draft.to} onChange={(to) => set({ to })} />
            ) : null}
          </Removable>
        ) : null}
        {shown.has("account") ? (
          <Removable label="account" onRemove={() => remove("account")}>
            <Select
              label="Account"
              value={accountValue}
              options={accountOptions}
              onChange={(id) => id !== "many" && set({ accountIds: [id] })}
            />
          </Removable>
        ) : null}
        {adder("Add condition", CONDITIONS)}
      </div>
      <h3>Then</h3>
      <div className="rule-fields">
        <Select
          label="Category"
          value={draft.categoryId}
          options={categoryOptions}
          onChange={(categoryId) => set({ categoryId })}
        />
        {shown.has("rename") ? (
          <Removable label="rename" onRemove={() => remove("rename")}>
            <label className="field">
              Rename merchant
              <input value={draft.rename} onChange={(e) => set({ rename: e.target.value })} />
            </label>
          </Removable>
        ) : null}
        {shown.has("payback") ? (
          <Removable label="payback" onRemove={() => remove("payback")}>
            <Select
              label="Payback for"
              value={draft.paybackCategoryId}
              options={categoryOptions}
              onChange={(paybackCategoryId) => set({ paybackCategoryId })}
            />
          </Removable>
        ) : null}
        {shown.has("tags") ? (
          <Removable label="tags" onRemove={() => remove("tags")}>
            <div className="field">
              <span>Tags</span>
              <RuleTags tags={tags} value={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
            </div>
          </Removable>
        ) : null}
        {shown.has("hide") ? (
          <Removable label="hide" onRemove={() => remove("hide")}>
            <span>Hide from spending</span>
          </Removable>
        ) : null}
        {adder("Add action", ACTIONS)}
      </div>
      <div className="rule-preview">
        <span className="muted small">Matches</span>
        <b className="rule-preview-count">
          {matched.length} {matched.length === 1 ? "transaction" : "transactions"}
        </b>
        {matched.slice(0, PREVIEW_LIMIT).map((t) => (
          <div className="rule-preview-row" key={t.id}>
            <TransactionLink id={t.id}>
              <TxName tx={t} />
              <small className="muted">
                {shortDate(t.date)}, {accountName(t.accountId)}
              </small>
            </TransactionLink>
            <span className={`num${t.amountCents > 0 ? " pos" : ""}`}>
              {formatSigned(t.amountCents)}
            </span>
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
