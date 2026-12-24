import type { Rule, Snapshot } from "@finances/core";

export const moveRuleTo = <S extends Pick<Snapshot, "rules">>(s: S, id: string, to: number): S => {
  const from = s.rules.findIndex((r) => r.id === id);
  if (from < 0) return s;
  const rules = [...s.rules];
  const [moved] = rules.splice(from, 1);
  if (moved) rules.splice(Math.max(0, Math.min(rules.length, to)), 0, moved);
  return { ...s, rules };
};

export const reinsertRules = (current: Rule[], restored: Rule[], order: string[]): Rule[] => {
  const rank = (id: string) => {
    const at = order.indexOf(id);
    return at < 0 ? order.length : at;
  };
  return [...current, ...restored].sort((a, b) => rank(a.id) - rank(b.id));
};
