import { type ChangeRow, linkWorth, seenOf } from "@finances/core";
import type { MatchPicks, BankMatches as Read } from "../../contract.ts";

export const importedAccounts = (read: Read) => {
  const { wholes } = linkWorth(read, { matches: {} });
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
  const figures = linkWorth(read, picks);
  const { wholes, netWorth } = figures;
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
  const { now, after, difference } = netWorth;
  return {
    rows,
    note: `. Net worth in cents now ${now}, after ${after}, difference ${difference}, left ${seenOf(figures).left}`,
  };
};
