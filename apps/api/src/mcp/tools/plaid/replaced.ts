import { type ChangeRow, replacementFigures } from "@finances/core";
import type { MatchPicks, BankMatches as Read } from "../../contract.ts";

const figures = (read: Read, picks: MatchPicks) => {
  const matched = new Set(Object.values(picks.matches));
  return replacementFigures({
    netWorthCents: read.netWorthCents,
    wholes: read.wholes.filter((w) => !matched.has(w.id)),
    accounts: read.accounts.map((a) => ({
      id: a.plaidAccount,
      cents: a.cents,
      insteadOfCents: read.earlierCents[picks.matches[a.plaidAccount] ?? ""] ?? 0,
    })),
    parts: picks.parts ?? {},
    chosenAll: new Set(picks.finished),
  });
};

export const importedAccounts = (read: Read) => {
  const { wholes } = figures(read, { matches: {} });
  return read.wholes.map(({ id, name, since, counted }) => ({
    id,
    name,
    balanceCents: wholes[id]?.totalCents ?? 0,
    leftCents: wholes[id]?.leftCents ?? 0,
    since,
    counted,
  }));
};

export const replacing = (read: Read, picks: MatchPicks) => {
  if (read.wholes.length === 0) return null;
  const { wholes, netWorth } = figures(read, picks);
  const rows: ChangeRow[] = read.wholes.flatMap((w) => {
    const after = wholes[w.id];
    return after
      ? [
          {
            entity: "account",
            entityId: w.id,
            field: "left_cents",
            before: w.cents,
            after: after.removed ? 0 : after.leftCents,
            label: w.name,
          },
        ]
      : [];
  });
  return { rows, note: `. Net worth in cents now ${netWorth.now}, after ${netWorth.after}` };
};
