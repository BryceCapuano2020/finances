import type { Chores } from "@finances/core";

export const navBadges = (chores: Chores): Record<string, number> => {
  const rules = chores.genericMerchants + chores.duplicateRules;
  return rules > 0 ? { "/settings/rules": rules } : {};
};
