import type { Goal } from "@finances/core";

const key = (g: Goal): string =>
  JSON.stringify([
    g.name.trim(),
    g.targetCents,
    g.currentCents,
    g.monthlyPlannedCents,
    [...(g.accountIds ?? [])].sort(),
    g.targetMonth ?? "",
  ]);

export const goalChanged = (saved: Goal, draft: Goal): boolean => key(saved) !== key(draft);
