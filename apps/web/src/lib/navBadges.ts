import type { Chores } from "@finances/core";

export const navBadges = (review: number, chores: Chores): Record<string, number> => {
  const counts = {
    "/review": review,
    "/settings/rules": chores.genericMerchants + chores.duplicateRules,
  };
  return Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0));
};
