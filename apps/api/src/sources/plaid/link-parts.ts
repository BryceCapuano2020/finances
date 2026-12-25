import type { Account, IsoDate, ReplaceAccount } from "@finances/core";

export interface PartChoices {
  parts?: Record<string, string>;
  finished?: string[];
}

export const replacements = (
  { parts = {}, finished = [] }: PartChoices,
  accounts: Account[],
  wholes: { id: string }[],
  picks: Map<string, string | null>,
  on: IsoDate,
): ReplaceAccount[] | null => {
  const offered = new Set(wholes.map((w) => w.id));
  const investment = new Set(
    accounts
      .filter((a) => a.type === "investment" && a.balanceMissing !== "never")
      .map((a) => a.id),
  );
  const matched = new Set(picks.values());
  const chosen = Object.entries(parts);
  const bad = ([id, whole]: [string, string]) =>
    !investment.has(id) || picks.get(id) || !offered.has(whole) || matched.has(whole);
  if (chosen.some(bad) || finished.some((id) => !Object.values(parts).includes(id))) return null;
  return [...new Set(Object.values(parts))].map((account) => ({
    account,
    parts: chosen.filter(([, whole]) => whole === account).map(([id]) => id),
    closes: finished.includes(account),
    on,
  }));
};
