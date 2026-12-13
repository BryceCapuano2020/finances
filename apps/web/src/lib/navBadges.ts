import { analyzeRules, type Snapshot } from "@finances/core";

const LABELS: Record<string, string> = {
  "/settings/rules": "flagged",
  "/settings/connections": "need attention",
};

export const badgeLabel = (path: string, count: number): string =>
  `${count} ${LABELS[path] ?? ""}`.trim();

export const navBadges = (snapshot: Snapshot, brokenConnections = 0): Record<string, number> => {
  const flagged = analyzeRules(snapshot.rules, snapshot.transactions).filter(
    (s) => s.duplicateOf || s.blockedBy,
  ).length;
  return {
    ...(flagged > 0 && { "/settings/rules": flagged }),
    ...(brokenConnections > 0 && { "/settings/connections": brokenConnections }),
  };
};
