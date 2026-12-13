import {
  type Account,
  accountDisplayName,
  type Category,
  cleanMerchant,
  type Rule,
  type Tag,
} from "@finances/core";
import { plannedLabel } from "./moneyInput.ts";

export interface WhenPart {
  label: string;
  value: string;
}

export type ThenPart =
  | { kind: "category"; label: string; categoryId: string }
  | { kind: "text"; label: string; value: string };

const AMOUNT_LABEL = {
  eq: "Amount is",
  gt: "Amount over",
  lt: "Amount under",
  between: "Amount between",
};

const amountValue = ({ op, cents, toCents }: NonNullable<Rule["criteria"]["amount"]>): string =>
  op === "between"
    ? `${plannedLabel(cents)} to ${plannedLabel(toCents ?? cents)}`
    : plannedLabel(cents);

export const whenParts = ({ criteria }: Rule, accounts: Account[]): WhenPart[] => {
  const { merchant, statementContains, amount, accountIds } = criteria;
  const parts: WhenPart[] = [
    ...(merchant
      ? [
          {
            label: merchant.op === "eq" ? "Merchant is" : "Merchant contains",
            value: cleanMerchant(merchant.value),
          },
        ]
      : []),
    ...(statementContains ? [{ label: "Statement contains", value: statementContains }] : []),
    ...(amount ? [{ label: AMOUNT_LABEL[amount.op], value: amountValue(amount) }] : []),
    ...(accountIds?.length
      ? [
          {
            label: "Account is",
            value: accountIds
              .map((id) => {
                const account = accounts.find((a) => a.id === id);
                return account ? accountDisplayName(account) : id;
              })
              .join(", "),
          },
        ]
      : []),
  ];
  return parts.length ? parts : [{ label: "Any transaction", value: "" }];
};

export const thenParts = ({ actions }: Rule, categories: Category[], tags: Tag[]): ThenPart[] => {
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? "Unknown";
  return [
    ...(actions.setCategoryId
      ? [
          {
            kind: "category" as const,
            label: name(actions.setCategoryId),
            categoryId: actions.setCategoryId,
          },
        ]
      : []),
    ...(actions.setMerchant
      ? [{ kind: "text" as const, label: "Rename to", value: actions.setMerchant }]
      : []),
    ...(actions.paybackCategoryId
      ? [
          {
            kind: "category" as const,
            label: `Payback for ${name(actions.paybackCategoryId)}`,
            categoryId: actions.paybackCategoryId,
          },
        ]
      : []),
    ...(actions.addTags ?? []).flatMap((id) => {
      const tag = tags.find((t) => t.id === id);
      return tag ? [{ kind: "text" as const, label: "Tag", value: tag.name }] : [];
    }),
    ...(actions.hide ? [{ kind: "text" as const, label: "Hide", value: "" }] : []),
  ];
};
