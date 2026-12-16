import {
  type Account,
  accountDisplayName,
  type Category,
  camelKeys,
  cleanMerchant,
  type Rule,
  type RuleStats,
  ruleActionsArgs,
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
  none: boolean;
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
  const category = actions.setCategoryId
    ? { id: actions.setCategoryId, name: name(actions.setCategoryId) }
    : null;
  const notes = [
    ...(actions.paybackCategoryId ? [`Payback for ${name(actions.paybackCategoryId)}`] : []),
    ...(actions.setMerchant ? [`Rename to ${actions.setMerchant}`] : []),
    ...(actions.addTags ?? []).flatMap((id) => {
      const tag = tags.find((t) => t.id === id);
      return tag ? [`Tag ${tag.name}`] : [];
    }),
    ...(actions.hide ? ["Hide from spending"] : []),
  ];
  return { category, notes, none: !category && notes.length === 0 };
};

const KNOWN_ACTIONS = Object.keys(camelKeys(ruleActionsArgs));

// The body that puts a deleted rule back. Actions an older version stored and
// this one does not know are left out: the server refuses them.
export const restoreBody = ({ id: _id, criteria, actions }: Rule): Omit<Rule, "id"> => ({
  criteria,
  actions: Object.fromEntries(
    Object.entries(actions).filter(([key]) => KNOWN_ACTIONS.includes(key)),
  ),
});

export interface RuleGroups {
  main: Rule[];
  unused: Rule[];
}

export const groupRules = (rules: Rule[], stats: Map<string, RuleStats>): RuleGroups => ({
  main: rules.filter((r) => !stats.get(r.id)?.unused),
  unused: rules.filter((r) => stats.get(r.id)?.unused),
});

export const numberRules = (rules: Rule[]): Map<string, number> =>
  new Map(rules.map((r, i) => [r.id, i + 1]));

export type DropPlace = "before" | "after";

export const dropIndex = (from: number, target: number, place: DropPlace): number => {
  const slot = place === "before" ? target : target + 1;
  return from < slot ? slot - 1 : slot;
};
