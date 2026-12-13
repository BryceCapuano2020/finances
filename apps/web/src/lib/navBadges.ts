import { analyzeRules, type Snapshot } from "@finances/core";

export const navBadges = (snapshot: Snapshot): Record<string, number> => {
  const flagged = analyzeRules(snapshot.rules, snapshot.transactions).filter(
    (s) => s.duplicateOf || s.blockedBy,
  ).length;
  return flagged > 0 ? { "/settings/rules": flagged } : {};
};
