import type { Rule, Snapshot, Transaction } from "../domain.ts";
import { listedRows } from "../flows/listed.ts";
import { ruleSignature } from "../insights/duplicate-rules.ts";
import { matchesRule } from "./match.ts";

export interface RuleStats {
  id: string;
  matchIds: string[];
  unused: boolean;
  blockedBy: string | null;
  duplicateOf: string | null;
}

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
    for (const tag of addTags ?? []) claim(r, `tag:${tag}`);
  }
  return claimed;
};

export const analyzeRules = (rules: Rule[], all: Transaction[]): RuleStats[] => {
  const won = new Map<string, Transaction[]>();
  const blocker = new Map<string, string>();
  const matchedAny = new Set<string>();
  for (const t of all) {
    const hits = rules.filter((r) => matchesRule(r, t));
    const [first] = hits;
    if (!first) continue;
    if (t.categoryFromUser) {
      // Saving a rule never changes a hand-categorized row, so it wins nothing.
      for (const r of hits) matchedAny.add(r.id);
      continue;
    }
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

export const ruleStats = (
  snapshot: Snapshot,
  rules: Rule[] = snapshot.rules,
  rows: readonly Transaction[] = snapshot.transactions,
): RuleStats[] => {
  const shown = new Set(listedRows(snapshot, rows).map((t) => t.id));
  return analyzeRules(rules, [...rows]).map((s) => ({
    ...s,
    matchIds: s.matchIds.filter((id) => shown.has(id)),
  }));
};
