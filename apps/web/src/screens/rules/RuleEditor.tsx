import {
  type Account,
  accountDisplayName,
  analyzeRules,
  type Category,
  type Rule,
  type Tag,
} from "@finances/core";
import { X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { MoneyInput } from "../../components/MoneyField.tsx";
import { Select, type SelectOption } from "../../components/Select.tsx";
import { TransactionLink } from "../../components/TransactionLink.tsx";
import { shortDate } from "../../lib/dates.ts";
import { createGate } from "../../lib/exclusive.ts";
import { formatSigned } from "../../lib/format.ts";
import { coreTransactions, type Transaction } from "../../lib/merchant.ts";
import { leaveRef } from "../../lib/motion.ts";
import {
  type AmountOp,
  criteriaFromDraft,
  draftIssues,
  type RuleDraft,
  ruleFromDraft,
} from "../../lib/ruleDraft.ts";
import { action } from "../../telemetry/action.ts";
import { sortCategories } from "../categories/model.ts";
import { TxName, useRowTitle } from "../transactions/TxTitle.tsx";
import { RuleTags } from "./RuleTags.tsx";

const PREVIEW_LIMIT = 6;

const AMOUNT_OPS: { value: AmountOp; label: string }[] = [
  { value: "gt", label: "Over" },
  { value: "lt", label: "Under" },
  { value: "between", label: "Between" },
  { value: "eq", label: "Exactly" },
];

type Field =
  | "statement"
  | "amount"
  | "account"
  | "category"
  | "rename"
  | "payback"
  | "tags"
  | "hide";

const CONDITIONS: { value: Field; label: string }[] = [
  { value: "statement", label: "Statement" },
  { value: "amount", label: "Amount out" },
  { value: "account", label: "Account" },
];

const ACTIONS: { value: Field; label: string }[] = [
  { value: "category", label: "Category" },
  { value: "rename", label: "Rename merchant" },
  { value: "payback", label: "Payback for" },
  { value: "tags", label: "Tags" },
  { value: "hide", label: "Hide from spending" },
];

const isTextField = (target: EventTarget): boolean =>
  target instanceof HTMLInputElement && !target.closest(".menu-popover, .picker, .rule-tags");

const usedFields = (d: RuleDraft): Set<Field> =>
  new Set<Field>([
    ...(d.statement.trim() ? (["statement"] as const) : []),
    ...(d.amountOp !== "any" ? (["amount"] as const) : []),
    ...(d.accountIds.length ? (["account"] as const) : []),
    ...(d.categoryId ? (["category"] as const) : []),
    ...(d.rename ? (["rename"] as const) : []),
    ...(d.paybackCategoryId ? (["payback"] as const) : []),
    ...(d.tagIds.length ? (["tags"] as const) : []),
    ...(d.hide ? (["hide"] as const) : []),
  ]);

const FIRST_CONTROL = ".rule-field-body input, .rule-field-body button, button";

const focusFirst = (el: Element | null | undefined, selector = FIRST_CONTROL) =>
  el?.querySelector<HTMLElement>(selector)?.focus();

const Line = ({
  field,
  label,
  issue,
  onRemove,
  children,
}: {
  field: string;
  label: string;
  issue?: string | undefined;
  onRemove?: () => void;
  children: ReactNode;
}) => (
  <div className="rule-field" data-field={field}>
    <span className="rule-field-label">{label}</span>
    <div className="rule-field-body">{children}</div>
    {onRemove ? (
      <button
        type="button"
        className="rule-remove"
        aria-label={`Remove ${label.toLowerCase()}`}
        onClick={onRemove}
      >
        <X size={14} strokeWidth={1.75} />
      </button>
    ) : (
      <span />
    )}
    {issue ? (
      <span className="rule-issue" role="alert">
        {issue}
      </span>
    ) : null}
  </div>
);

const PreviewSource = ({ tx, account }: { tx: Transaction; account: string }) => {
  const { venmo } = useRowTitle(tx);
  return (
    <small className="muted">
      {[venmo ? "Venmo" : null, shortDate(tx.date), account].filter(Boolean).join(", ")}
    </small>
  );
};

const Pick = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}) => (
  <Select
    label={label}
    value={value}
    options={options}
    triggerContent={options.find((o) => o.value === value)?.label ?? "Choose"}
    onChange={onChange}
  />
);

interface Props {
  rule: Rule | null;
  draft: RuleDraft;
  rules: Rule[];
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  transactions: Transaction[];
  onDraft: (draft: RuleDraft) => void;
  onSave: (body: Omit<Rule, "id">) => Promise<boolean>;
  onDelete: () => void;
  onClose: () => void;
}

export const RuleEditor = ({
  rule,
  draft,
  rules,
  accounts,
  categories,
  tags,
  transactions,
  onDraft,
  onSave,
  onDelete,
  onClose,
}: Props) => {
  const [shown, setShown] = useState<Set<Field>>(() => usedFields(draft));
  const [all, setAll] = useState(false);
  const merchant = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement | null>(null);
  const attachRoot = useCallback((el: HTMLElement | null) => {
    root.current = el;
    return leaveRef(el);
  }, []);
  const afterRender = useRef<(() => void) | null>(null);
  useEffect(() => {
    afterRender.current?.();
    afterRender.current = null;
  });
  useEffect(() => {
    const input = merchant.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    // WebKit does not always scroll on focus. scroll-margin keeps it above the tab bar.
    input.scrollIntoView({ block: "nearest" });
  }, []);
  const set = (patch: Partial<RuleDraft>) => onDraft({ ...draft, ...patch });
  const body = ruleFromDraft(draft);
  const criteria = criteriaFromDraft(draft);
  const matched = useMemo(() => {
    if (!criteria) return [];
    const self = { id: rule?.id ?? "draft", criteria, actions: body?.actions ?? {} };
    const list = rule ? rules.map((r) => (r.id === rule.id ? self : r)) : [self, ...rules];
    const ids = new Set(
      analyzeRules(list, coreTransactions(transactions)).find((s) => s.id === self.id)?.matchIds,
    );
    return transactions.filter((t) => ids.has(t.id));
  }, [criteria, body, rule, rules, transactions]);
  const accountName = (id: string) => {
    const account = accounts.find((a) => a.id === id);
    return account ? accountDisplayName(account) : id;
  };
  const categoryOptions = (current: string) =>
    sortCategories(categories)
      .filter((c) => !c.disabled || c.id === current)
      .map((c) => ({ value: c.id, label: c.name, hint: c.group }));
  const accountOptions = [
    ...(draft.accountIds.length > 1
      ? [{ value: "many", label: `${draft.accountIds.length} accounts` }]
      : []),
    ...accounts
      .filter((a) => !a.closedOn || draft.accountIds.includes(a.id))
      .map((a) => ({ value: a.id, label: accountDisplayName(a) })),
  ];
  const accountValue = draft.accountIds.length > 1 ? "many" : (draft.accountIds[0] ?? "");

  const add = (field: Field) => {
    setShown((s) => new Set(s).add(field));
    afterRender.current = () =>
      focusFirst(
        root.current?.querySelector(`[data-field="${field}"]`),
        field === "amount" ? ".rule-field-body input" : FIRST_CONTROL,
      );
    if (field === "amount") set({ amountOp: "gt" });
    if (field === "hide") set({ hide: true });
  };
  const remove = (field: Field) => {
    const line = root.current?.querySelector(`[data-field="${field}"]`);
    const parent = line?.parentElement;
    const index = line && parent ? Array.from(parent.children).indexOf(line) : -1;
    afterRender.current = () => focusFirst(parent?.children[index]);
    setShown((s) => {
      const next = new Set(s);
      next.delete(field);
      return next;
    });
    const cleared: Record<Field, Partial<RuleDraft>> = {
      statement: { statement: "" },
      amount: { amountOp: "any", from: "", to: "" },
      account: { accountIds: [] },
      category: { categoryId: "" },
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

  const drafted = draftIssues(draft);
  const issues: Partial<Record<Field, string>> = {
    ...(drafted.amount ? { amount: drafted.amount } : {}),
    ...(shown.has("statement") && !draft.statement.trim() ? { statement: "Enter text" } : {}),
    ...(shown.has("account") && !draft.accountIds.length ? { account: "Choose an account" } : {}),
    ...(shown.has("category") && !draft.categoryId ? { category: "Choose a category" } : {}),
    ...(shown.has("rename") && !draft.rename.trim() ? { rename: "Enter a name" } : {}),
    ...(drafted.payback
      ? { payback: drafted.payback }
      : shown.has("payback") && !draft.paybackCategoryId
        ? { payback: "Choose a category" }
        : {}),
    ...(shown.has("tags") && !draft.tagIds.length ? { tags: "Choose a tag" } : {}),
  };
  const valid = body !== null && Object.keys(issues).length === 0;
  const title = rule ? "Edit rule" : "New rule";
  const [saving, setSaving] = useState(false);
  const gate = useRef(createGate()).current;
  const save = () =>
    body &&
    gate(async () => {
      setSaving(true);
      try {
        if (await onSave(body)) onClose();
      } finally {
        setSaving(false);
      }
    });
  const visible = all ? matched : matched.slice(0, PREVIEW_LIMIT);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the editor from any field
    <aside
      ref={attachRoot}
      className="rules-editor"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Enter" && valid && isTextField(e.target)) {
          e.preventDefault();
          save();
          return;
        }
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="rules-editor-col">
        <h2>{title}</h2>
        <h3>When</h3>
        <div className="rule-fields">
          <Line
            field="merchant"
            label="Merchant"
            issue={!criteria && !draft.merchant.trim() ? "Add a condition" : undefined}
          >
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
              ref={merchant}
              aria-label="Merchant"
              value={draft.merchant}
              onChange={(e) => set({ merchant: e.target.value })}
            />
          </Line>
          {shown.has("statement") ? (
            <Line
              field="statement"
              label="Statement"
              issue={issues.statement}
              onRemove={() => remove("statement")}
            >
              <span className="muted rule-word">contains</span>
              <input
                aria-label="Statement text"
                maxLength={200}
                value={draft.statement}
                onChange={(e) => set({ statement: e.target.value })}
              />
            </Line>
          ) : null}
          {shown.has("amount") ? (
            <Line
              field="amount"
              label="Amount out"
              issue={issues.amount}
              onRemove={() => remove("amount")}
            >
              <Pick
                label="Amount"
                value={draft.amountOp}
                options={AMOUNT_OPS}
                onChange={(amountOp) => set({ amountOp: amountOp as AmountOp })}
              />
              <MoneyInput
                aria-label={draft.amountOp === "between" ? "From" : "Value"}
                value={draft.from}
                onChange={(from) => set({ from })}
              />
              {draft.amountOp === "between" ? (
                <MoneyInput aria-label="To" value={draft.to} onChange={(to) => set({ to })} />
              ) : null}
            </Line>
          ) : null}
          {shown.has("account") ? (
            <Line
              field="account"
              label="Account"
              issue={issues.account}
              onRemove={() => remove("account")}
            >
              <Pick
                label="Account"
                value={accountValue}
                options={accountOptions}
                onChange={(id) => id !== "many" && set({ accountIds: [id] })}
              />
            </Line>
          ) : null}
          {adder("Add condition", CONDITIONS)}
        </div>
        <h3>Then</h3>
        <div className="rule-fields">
          {shown.has("category") ? (
            <Line
              field="category"
              label="Category"
              issue={issues.category}
              onRemove={() => remove("category")}
            >
              <Pick
                label="Category"
                value={draft.categoryId}
                options={categoryOptions(draft.categoryId)}
                onChange={(categoryId) => set({ categoryId })}
              />
            </Line>
          ) : null}
          {shown.has("rename") ? (
            <Line
              field="rename"
              label="Rename"
              issue={issues.rename}
              onRemove={() => remove("rename")}
            >
              <input
                aria-label="Rename merchant"
                value={draft.rename}
                onChange={(e) => set({ rename: e.target.value })}
              />
            </Line>
          ) : null}
          {shown.has("payback") ? (
            <Line
              field="payback"
              label="Payback for"
              issue={issues.payback}
              onRemove={() => remove("payback")}
            >
              <Pick
                label="Payback for"
                value={draft.paybackCategoryId}
                options={categoryOptions(draft.paybackCategoryId)}
                onChange={(paybackCategoryId) => set({ paybackCategoryId })}
              />
            </Line>
          ) : null}
          {shown.has("tags") ? (
            <Line field="tags" label="Tags" issue={issues.tags} onRemove={() => remove("tags")}>
              <RuleTags tags={tags} value={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
            </Line>
          ) : null}
          {shown.has("hide") ? (
            <Line field="hide" label="Hide from spending" onRemove={() => remove("hide")}>
              <span />
            </Line>
          ) : null}
          {adder("Add action", ACTIONS)}
        </div>
        <div className="actions">
          <Button
            variant="primary"
            disabled={!valid || saving}
            {...action("rules.save")}
            onClick={save}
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
      </div>
      <div className="rule-preview">
        <span className="muted small">Matches</span>
        <b className="rule-preview-count">
          {matched.length} {matched.length === 1 ? "transaction" : "transactions"}
        </b>
        {visible.map((t) => (
          <div className="rule-preview-row" key={t.id}>
            <TransactionLink id={t.id}>
              <TxName tx={t} />
              <PreviewSource tx={t} account={accountName(t.accountId)} />
            </TransactionLink>
            <span className={`num${t.amountCents > 0 ? " pos" : ""}`}>
              {formatSigned(t.amountCents)}
            </span>
          </div>
        ))}
        {matched.length > PREVIEW_LIMIT ? (
          <button type="button" className="rule-show-all" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${matched.length}`}
          </button>
        ) : null}
      </div>
    </aside>
  );
};
