import type { Rule, Transaction } from "../domain.ts";
import { ruleSignature } from "../insights/duplicate-rules.ts";
import { matchesRule } from "./match.ts";

export interface RuleStats {
  id: string;
  matchIds: string[];
  unused: boolean;
  blockedBy: string | null;
  duplicateOf: string | null;
}

const twinKey = (t: Transaction): string =>
  [t.accountId, t.date, t.amountCents, t.merchant.toLowerCase()].join("|");

const withoutPendingTwins = (transactions: Transaction[]): Transaction[] => {
  const posted = new Set(transactions.filter((t) => !t.pending).map(twinKey));
  return transactions.filter((t) => !t.pending || !posted.has(twinKey(t)));
};

const contributors = (hits: Rule[], t: Transaction): Set<string> => {
  const claimed = new Set<string>();
  const taken = new Set<string>();
  const claim = (rule: Rule, key: string) => {
    if (taken.has(key)) return;
    taken.add(key);
    claimed.add(rule.id);
  };
  const setsCategory = hits.some((r) => r.actions.setCategoryId);
  for (const r of hits) {
    const { setCategoryId, setMerchant, paybackCategoryId, addTags, hide } = r.actions;
    if (Object.keys(r.actions).length === 0) claim(r, `bare:${r.id}`);
    if (setCategoryId) claim(r, "category");
    if (setMerchant) claim(r, "merchant");
    if (paybackCategoryId && t.amountCents > 0 && !setsCategory) claim(r, "payback");
    if (hide) claim(r, "hide");
    for (const tag of addTags ?? []) if (!t.tagIds?.includes(tag)) claim(r, `tag:${tag}`);
  }
  return claimed;
};

export const analyzeRules = (rules: Rule[], all: Transaction[]): RuleStats[] => {
  const transactions = withoutPendingTwins(all);
  const won = new Map<string, Transaction[]>();
  const blocker = new Map<string, string>();
  const matchedAny = new Set<string>();
  for (const t of transactions) {
    const hits = rules.filter((r) => matchesRule(r, t));
    const [first] = hits;
    if (!first) continue;
    const claimed = contributors(hits, t);
    for (const r of hits) {
      matchedAny.add(r.id);
      if (claimed.has(r.id)) won.set(r.id, [...(won.get(r.id) ?? []), t]);
      else if (r !== first && !blocker.has(r.id)) blocker.set(r.id, first.id);
    }
  }
  const firstWithSignature = new Map<string, string>();
  return rules.map((r) => {
    const signature = ruleSignature(r);
    const original = firstWithSignature.get(signature) ?? null;
    if (!original) firstWithSignature.set(signature, r.id);
    const matches = won.get(r.id) ?? [];
    return {
      id: r.id,
      matchIds: matches.map((t) => t.id),
      unused: !matchedAny.has(r.id),
      blockedBy: matches.length === 0 && !original ? (blocker.get(r.id) ?? null) : null,
      duplicateOf: original,
    };
  });
};
