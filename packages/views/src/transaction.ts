import {
  accountDisplayName,
  accountLead,
  accountRowName,
  apportionShown,
  categoryRuleId,
  cleanMerchant,
  deletionEffects,
  entryFor,
  isNeverPosted,
  parentId,
  paybackNet,
  personOf,
  type Rule,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { iconFor } from "./category-icon.ts";
import { type Params, type Prepared, prepare, text, type View } from "./context.ts";
import { fullDate, shortDay } from "./dates.ts";
import { moneyFormat, signedBy } from "./format.ts";
import { chargesFor, paybackFor, transferIds } from "./paybacks.ts";
import { titles, toneName } from "./row.ts";
import { txAmount } from "./tx-amount.ts";

const exact = moneyFormat(true);
const planned = (cents: number) => exact.formatCents(cents).replace(/\.00$/, "");

const amountText = ({ op, cents, toCents }: NonNullable<Rule["criteria"]["amount"]>): string => {
  if (op === "between") return `${planned(cents)} to ${planned(toCents ?? cents)}`;
  const word = { gt: "over ", lt: "under ", eq: "" }[op];
  return `${word}${planned(cents)}`;
};

const ruleName = (rule: Rule, accounts: Snapshot["accounts"]): string | null => {
  const { merchant, statementContains, amount, accountIds } = rule.criteria;
  if (merchant) return cleanMerchant(merchant.value);
  if (statementContains) return `statement ${statementContains}`;
  if (amount) return amountText(amount);
  if (!accountIds?.length) return "Any transaction";
  return accountIds
    .map((id) => {
      const account = accounts.find((a) => a.id === id);
      return account ? accountDisplayName(account) : id;
    })
    .join(", ");
};

const categoryOf = (snapshot: Snapshot, id: string | null | undefined) =>
  snapshot.categories.find((c) => c.id === id);

const paybackOf = (view: Prepared, tx: Transaction) => {
  const { snapshot, money } = view;
  const chargeId = paybackFor(tx, snapshot.paybackLinks ?? [])?.chargeId;
  const linked = snapshot.transactions.find((t) => t.id === chargeId);
  const chargeKind = categoryOf(snapshot, linked?.categoryId)?.kind;
  const charge = chargeKind === "income" || chargeKind === "transfer" ? undefined : linked;
  const kind = categoryOf(snapshot, tx.categoryId)?.kind;
  if (tx.amountCents <= 0 || kind === "income" || kind === "transfer") return null;
  const offered = chargesFor(snapshot.transactions, tx, snapshot.paybackLinks ?? []).filter((c) => {
    const k = categoryOf(snapshot, c.categoryId)?.kind;
    return k !== "income" && k !== "transfer";
  });
  return {
    label: "Payback",
    choices: offered.map((c) => ({
      id: c.id,
      title: titles(view.accounts)(c).title,
      hint: `${shortDay(c.date, view.today)} ${money.formatCents(Math.abs(c.amountCents))}`,
    })),
    linked: charge
      ? {
          id: charge.id,
          title: titles(view.accounts)(charge).title,
          date: shortDay(charge.date, view.today),
          amount: money.formatCents(Math.abs(charge.amountCents)),
        }
      : null,
  };
};

const netOf = ({ snapshot, money }: Prepared, tx: Transaction) => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const net = paybackNet(tx, snapshot.paybackLinks ?? [], byId);
  return net
    ? {
        label: "Net cost",
        value: money.formatCents(net.netCents),
        details: `Gross ${money.formatCents(net.grossCents)}, paid back ${money.formatCents(net.paybackCents)}`,
      }
    : null;
};

const splitsOf = ({ snapshot, money }: Prepared, tx: Transaction) => {
  const lines = tx.splits ?? [];
  const shown = apportionShown(
    lines.map((l) => l.amountCents),
    money.whole,
  );
  return lines.map((line, i) => ({
    category: categoryOf(snapshot, line.categoryId)?.name ?? "Uncategorized",
    categoryId: line.categoryId,
    amount: signedBy(shown[i] ?? line.amountCents, money.formatCents),
  }));
};

const ruleOf = ({ snapshot }: Prepared, tx: Transaction) => {
  const id = tx.splits?.length ? undefined : categoryRuleId(snapshot.rules, tx);
  const rule = snapshot.rules.find((r) => r.id === id);
  return rule
    ? { id: rule.id, label: "Set by rule", name: ruleName(rule, snapshot.accounts) }
    : null;
};

export const transaction: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, money } = view;
  const id = text(params, "id");
  const wanted = parentId(id ?? "");
  const tx =
    snapshot.transactions.find((t) => t.id === wanted) ??
    context.older?.find((t) => t.id === wanted);
  if (!tx) return { id, missing: "Transaction not found" };
  const category = categoryOf(snapshot, tx.categoryId);
  const amount = txAmount(money, tx, category, transferIds(snapshot.transferPairs).has(tx.id));
  const lead = accountLead(view.accounts, tx.accountId);
  const account = view.accounts.find((a) => a.id === lead);
  const unposted = isNeverPosted(snapshot, tx);
  const stream = entryFor(snapshot.schedule ?? [], tx);
  const name = titles(view.accounts)(tx);
  const effects = deletionEffects(snapshot, tx);
  const person = personOf(tx, view.accounts.find((a) => a.id === tx.accountId)?.institution);
  const tagNames = new Map((snapshot.tags ?? []).map((t) => [t.id, t.name]));
  return {
    id: tx.id,
    ...name,
    icon: category ? iconFor(snapshot.categories, category.name, category.group) : null,
    logoUrl: tx.logoUrl ?? null,
    person,
    merchantId: name.venmo || person ? null : (tx.sourceMerchant ?? tx.merchant),
    amount: { text: amount.text, tone: toneName(amount.tone) },
    badge: unposted ? "Never posted" : tx.pending ? "Pending" : null,
    source: [
      ...(account ? [{ label: "Account", value: accountRowName(account) }] : []),
      ...(tx.rawDescription ? [{ label: "Bank text", value: tx.rawDescription }] : []),
    ],
    merchant: tx.merchant,
    date: tx.date,
    today: view.today,
    dateLabel: fullDate(tx.date),
    manualAmount: account?.source === "manual",
    category: tx.splits?.length
      ? null
      : { id: tx.categoryId, name: category?.name ?? "Uncategorized" },
    splits: splitsOf(view, tx),
    rule: ruleOf(view, tx),
    payback: paybackOf(view, tx),
    net: netOf(view, tx),
    tags: (tx.tagIds ?? []).map((tag) => ({ id: tag, name: tagNames.get(tag) ?? tag })),
    notes: tx.notes,
    toggles: [
      { key: "reviewed", label: "Reviewed", on: tx.reviewed },
      {
        key: "excluded",
        label: "Exclude from reports",
        on: unposted || tx.countAsSpending === false,
      },
      ...(stream
        ? [{ key: "recurring", label: "Recurring", on: stream.state !== "dismissed" }]
        : []),
    ],
    addBill:
      !unposted &&
      tx.amountCents < 0 &&
      category?.kind === "expense" &&
      (!stream || stream.state === "dismissed")
        ? "Add bill"
        : null,
    deleteEffects: effects.length ? `Delete also removes ${effects.join(", ")}` : null,
  };
};
