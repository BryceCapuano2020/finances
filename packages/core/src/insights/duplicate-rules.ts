import type { Rule, Snapshot } from "../domain.ts";

const normalize = (value: unknown): unknown => {
  if (typeof value === "string") return value.trim().replace(/\s+/g, " ").toLowerCase();
  if (Array.isArray(value))
    return value.map(normalize).sort((a, b) => cmp(JSON.stringify(a), JSON.stringify(b)));
  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return Object.fromEntries(
      entries.sort(([a], [b]) => cmp(a, b)).map(([k, v]) => [k, normalize(v)]),
    );
  }
  return value;
};

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const ruleSignature = (rule: Rule): string =>
  JSON.stringify(normalize({ criteria: rule.criteria, actions: rule.actions }));

export const duplicateRuleGroups = (snapshot: Snapshot): string[][] => {
  const groups = new Map<string, string[]>();
  for (const rule of snapshot.rules) {
    const key = ruleSignature(rule);
    groups.set(key, [...(groups.get(key) ?? []), rule.id]);
  }
  return [...groups.values()].filter((ids) => ids.length >= 2).map((ids) => [...ids].sort(cmp));
};
