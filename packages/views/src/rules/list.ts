import { analyzeRules, type Rule, type RuleStats } from "@finances/core";
import { iconFor } from "../category-icon.ts";
import { prepare, type View } from "../context.ts";
import { groupRules, numberRules, thenView, whenView } from "./describe.ts";

const status = ({ duplicateOf, blockedBy }: RuleStats, numbers: Map<string, number>) => {
  if (duplicateOf) return `Duplicate of ${numbers.get(duplicateOf) ?? 0}`;
  if (blockedBy) return `Blocked by ${numbers.get(blockedBy) ?? 0}`;
  return null;
};

export const ruleList: View = (context) => {
  const { snapshot } = prepare(context);
  const stats = new Map(analyzeRules(snapshot.rules, snapshot.transactions).map((s) => [s.id, s]));
  const numbers = numberRules(snapshot.rules);
  const tags = snapshot.tags ?? [];
  const row = (rule: Rule) => {
    const found = stats.get(rule.id) as RuleStats;
    const when = whenView(rule, snapshot.accounts);
    const then = thenView(rule, snapshot.categories, tags);
    const category = snapshot.categories.find((c) => c.id === then.category?.id);
    return {
      id: rule.id,
      index: (numbers.get(rule.id) ?? 1) - 1,
      number: String(numbers.get(rule.id) ?? 0),
      title: [when.lead, when.main].filter(Boolean).join(" "),
      conditions: when.extras.map((x) => `and ${x}`),
      category: then.category?.name ?? null,
      icon: category ? iconFor(snapshot.categories, category.name, category.group) : null,
      notes: then.none ? ["No actions"] : then.notes,
      status: status(found, numbers),
      matches: String(found.matchIds.length),
      unused: found.unused,
    };
  };
  const { main, unused } = groupRules(snapshot.rules, stats);
  return {
    rows: main.map(row),
    unused: unused.map(row),
    unusedTitle: unused.length ? `Unused ${unused.length}` : null,
    empty: snapshot.rules.length ? null : "No rules",
  };
};
