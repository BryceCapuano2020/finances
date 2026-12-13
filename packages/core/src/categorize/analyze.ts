import type { IsoDate, Rule, Transaction } from "../domain.ts";
import { ruleSignature } from "../insights/duplicate-rules.ts";
import { matchesRule } from "./match.ts";

export interface RuleStats {
  id: string;
  matchIds: string[];
  lastDate: IsoDate | null;
  unused: boolean;
  blockedBy: string | null;
  duplicateOf: string | null;
}

const newest = (dates: IsoDate[]): IsoDate | null =>
  dates.reduce<IsoDate | null>((best, d) => (best === null || d > best ? d : best), null);

const twinKey = (t: Transaction): string =>
  [t.accountId, t.date, t.amountCents, t.merchant.toLowerCase()].join("|");

const withoutPendingTwins = (transactions: Transaction[]): Transaction[] => {
  const posted = new Set(transactions.filter((t) => !t.pending).map(twinKey));
  return transactions.filter((t) => !t.pending || !posted.has(twinKey(t)));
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
    won.set(first.id, [...(won.get(first.id) ?? []), t]);
    for (const r of hits) {
      matchedAny.add(r.id);
      if (r !== first && !blocker.has(r.id)) blocker.set(r.id, first.id);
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
      lastDate: newest(matches.map((t) => t.date)),
      unused: !matchedAny.has(r.id),
      blockedBy: matches.length === 0 && !original ? (blocker.get(r.id) ?? null) : null,
      duplicateOf: original,
    };
  });
};
