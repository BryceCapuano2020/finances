import {
  accountDisplayName,
  analyzeRules,
  type IsoDate,
  type Rule,
  rowTitle,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { type Params, prepare, text, type View } from "../context.ts";
import { shortDay } from "../dates.ts";
import type { MoneyFormat } from "../format.ts";
import { inTone } from "../row.ts";
import { restoreBody } from "./describe.ts";
import {
  criteriaFromDraft,
  draftFromRule,
  draftIssues,
  emptyDraft,
  type RuleDraft,
  ruleFromDraft,
} from "./draft.ts";

const PREVIEW_LIMIT = 6;

const CONDITIONS = [
  { value: "statement", label: "Statement" },
  { value: "amount", label: "Amount out" },
  { value: "account", label: "Account" },
] as const;

const ACTIONS = [
  { value: "category", label: "Category" },
  { value: "rename", label: "Rename merchant" },
  { value: "payback", label: "Payback for" },
  { value: "tags", label: "Tags" },
  { value: "hide", label: "Hide from spending" },
] as const;

export type RuleField = (typeof CONDITIONS | typeof ACTIONS)[number]["value"];

const usedFields = (d: RuleDraft): RuleField[] => {
  const used: [RuleField, unknown][] = [
    ["statement", d.statement.trim()],
    ["amount", d.amountOp !== "any"],
    ["account", d.accountIds.length],
    ["category", d.categoryId],
    ["rename", d.rename],
    ["payback", d.paybackCategoryId],
    ["tags", d.tagIds.length],
    ["hide", d.hide],
  ];
  return used.flatMap(([field, on]) => (on ? [field] : []));
};

const issuesOf = (d: RuleDraft, shown: Set<RuleField>) => {
  const drafted = draftIssues(d);
  const missing = (field: RuleField, empty: boolean, message: string) =>
    shown.has(field) && empty ? message : null;
  return {
    merchant: !criteriaFromDraft(d) && !d.merchant.trim() ? "Add a condition" : null,
    statement: missing("statement", !d.statement.trim(), "Enter text"),
    amount: drafted.amount ?? null,
    account: missing("account", !d.accountIds.length, "Choose an account"),
    category: missing("category", !d.categoryId, "Choose a category"),
    rename: missing("rename", !d.rename.trim(), "Enter a name"),
    payback: drafted.payback ?? missing("payback", !d.paybackCategoryId, "Choose a category"),
    tags: missing("tags", !d.tagIds.length, "Choose a tag"),
  };
};

const matchesOf = (snapshot: Snapshot, rule: Rule | undefined, d: RuleDraft): Transaction[] => {
  const criteria = criteriaFromDraft(d);
  if (!criteria) return [];
  const self = { id: rule?.id ?? "draft", criteria, actions: ruleFromDraft(d)?.actions ?? {} };
  const rules = rule
    ? snapshot.rules.map((r) => (r.id === rule.id ? self : r))
    : [self, ...snapshot.rules];
  const ids = new Set(
    analyzeRules(rules, snapshot.transactions).find((s) => s.id === self.id)?.matchIds,
  );
  return snapshot.transactions.filter((t) => ids.has(t.id));
};

const previewRow =
  (snapshot: Snapshot, accounts: Snapshot["accounts"], money: MoneyFormat, today: IsoDate) =>
  (t: Transaction) => {
    const own = accounts.find((a) => a.id === t.accountId);
    const { title, venmo } = rowTitle(t, own?.institution);
    const shown = snapshot.accounts.find((a) => a.id === t.accountId);
    const account = shown ? accountDisplayName(shown) : t.accountId;
    return {
      id: t.id,
      title,
      detail: [venmo ? "Venmo" : null, shortDay(t.date, today), account].filter(Boolean).join(", "),
      amount: { text: money.formatSigned(t.amountCents), tone: inTone(t.amountCents > 0) },
    };
  };

const draftIn = (params: Params, rule: Rule | undefined): RuleDraft =>
  (params.draft as RuleDraft | undefined) ?? (rule ? draftFromRule(rule) : emptyDraft());

export const ruleEditor: View = (context, params: Params = {}) => {
  const { snapshot, accounts, money, today } = prepare(context, params);
  const id = text(params, "id");
  const rule = snapshot.rules.find((r) => r.id === id);
  const draft = draftIn(params, rule);
  const shown = new Set((params.shown as RuleField[] | undefined) ?? usedFields(draft));
  const issues = issuesOf(draft, shown);
  const matched = matchesOf(snapshot, rule, draft);
  const listed = params.all === true ? matched : matched.slice(0, PREVIEW_LIMIT);
  const nameOf = (categoryId: string) =>
    snapshot.categories.find((c) => c.id === categoryId)?.name ?? "Choose";
  const accountRows = snapshot.accounts
    .filter((a) => !a.closedOn || draft.accountIds.includes(a.id))
    .map((a) => ({ id: a.id, name: accountDisplayName(a) }));
  return {
    title: rule ? "Edit rule" : "New rule",
    missing: id && !rule ? "Rule not found" : null,
    draft,
    shown: [...shown],
    issues,
    valid: ruleFromDraft(draft) !== null && Object.values(issues).every((i) => i === null),
    previous: rule ? JSON.stringify(restoreBody(rule)) : null,
    conditions: CONDITIONS.filter((o) => !shown.has(o.value)),
    actions: ACTIONS.filter((o) => !shown.has(o.value)),
    category: nameOf(draft.categoryId),
    payback: nameOf(draft.paybackCategoryId),
    account:
      draft.accountIds.length > 1
        ? `${draft.accountIds.length} accounts`
        : (accountRows.find((a) => a.id === draft.accountIds[0])?.name ?? "Choose"),
    accounts: accountRows,
    tags: (snapshot.tags ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      selected: draft.tagIds.includes(t.id),
    })),
    matches: {
      count: `${matched.length} ${matched.length === 1 ? "transaction" : "transactions"}`,
      rows: listed.map(previewRow(snapshot, accounts, money, today)),
      more:
        matched.length <= PREVIEW_LIMIT
          ? null
          : params.all === true
            ? "Show fewer"
            : `Show all ${matched.length}`,
    },
  };
};
