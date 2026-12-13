import {
  type Account,
  accountDisplayName,
  type Category,
  cleanMerchant,
  type Rule,
  type Tag,
} from "@finances/core";
import { plannedLabel } from "./moneyInput.ts";

export interface WhenView {
  lead: string;
  main: string;
  extras: string[];
}

export interface ThenView {
  category: { id: string; name: string } | null;
  notes: string[];
}

const amountText = ({ op, cents, toCents }: NonNullable<Rule["criteria"]["amount"]>): string => {
  if (op === "between") return `${plannedLabel(cents)} to ${plannedLabel(toCents ?? cents)}`;
  const word = { gt: "over ", lt: "under ", eq: "" }[op];
  return `${word}${plannedLabel(cents)}`;
};

export const whenView = ({ criteria }: Rule, accounts: Account[]): WhenView => {
  const { merchant, statementContains, amount, accountIds } = criteria;
  const extras = [
    ...(statementContains ? [`statement ${statementContains}`] : []),
    ...(amount ? [amountText(amount)] : []),
    ...(accountIds?.length
      ? [
          accountIds
            .map((id) => {
              const account = accounts.find((a) => a.id === id);
              return account ? accountDisplayName(account) : id;
            })
            .join(", "),
        ]
      : []),
  ];
  if (merchant)
    return {
      lead: merchant.op === "contains" ? "contains" : "",
      main: cleanMerchant(merchant.value),
      extras,
    };
  const [first, ...rest] = extras;
  return { lead: "", main: first ?? "Any transaction", extras: rest };
};

export const thenView = ({ actions }: Rule, categories: Category[], tags: Tag[]): ThenView => {
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? "Unknown";
  return {
    category: actions.setCategoryId
      ? { id: actions.setCategoryId, name: name(actions.setCategoryId) }
      : null,
    notes: [
      ...(actions.paybackCategoryId ? [`Payback, ${name(actions.paybackCategoryId)}`] : []),
      ...(actions.setMerchant ? [`Rename to ${actions.setMerchant}`] : []),
      ...(actions.addTags ?? []).flatMap((id) => {
        const tag = tags.find((t) => t.id === id);
        return tag ? [`Tag ${tag.name}`] : [];
      }),
      ...(actions.hide ? ["Hidden"] : []),
    ],
  };
};
