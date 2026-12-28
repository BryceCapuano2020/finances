import type { ReplaceAccount } from "../commands/replace-account.ts";
import type { Account, Cents, IsoDate } from "../domain.ts";
import { closeAmounts } from "../networth/gap.ts";
import { differenceCents } from "../views/rounding.ts";

export { closeAmounts };

export interface Replacement {
  netWorthCents: Cents;
  wholes: { id: string; cents: Cents; counted?: { cents: Cents }[] }[];
  accounts: { id: string; cents: Cents | null; insteadOfCents?: Cents | null }[];
  parts: Record<string, string>;
  chosenAll: ReadonlySet<string>;
}

export interface WholeFigures {
  totalCents: Cents;
  leftCents: Cents;
  removed: boolean;
  ask: boolean;
}

export const replacementFigures = ({
  netWorthCents,
  wholes,
  accounts,
  parts,
  chosenAll,
}: Replacement) => {
  let after = netWorthCents;
  for (const a of accounts)
    if (a.cents !== null && a.insteadOfCents !== null) after += a.cents - (a.insteadOfCents ?? 0);
  const figures: Record<string, WholeFigures> = {};
  for (const whole of wholes) {
    const ticked = accounts.filter((a) => parts[a.id] === whole.id);
    const taken = ticked.reduce((sum, a) => sum + (a.cents ?? 0), 0);
    const leftCents = Math.max(0, whole.cents - taken);
    const ask = ticked.length > 0 && leftCents > 0;
    const removed = ticked.length > 0 && (leftCents === 0 || chosenAll.has(whole.id));
    after -= Math.min(whole.cents, taken) + (removed ? leftCents : 0);
    const totalCents = (whole.counted ?? []).reduce((sum, a) => sum + a.cents, whole.cents);
    figures[whole.id] = { totalCents, leftCents, removed, ask };
  }
  const netWorth = { now: netWorthCents, after, difference: after - netWorthCents };
  return { wholes: figures, netWorth };
};

export const replacedShownCents = (
  { totalCents, leftCents }: Pick<WholeFigures, "totalCents" | "leftCents">,
  whole: boolean,
): Cents => differenceCents(totalCents, leftCents, whole);

export const earlierOf = (
  earlier: Record<string, Cents | null>,
  match: string | null | undefined,
): Cents | null => {
  const cents = earlier[match ?? ""];
  return cents === undefined ? 0 : cents;
};

export interface LinkRead {
  netWorthCents: Cents;
  earlierCents: Record<string, Cents | null>;
  wholes: Replacement["wholes"];
  accounts: { plaidAccount: string; cents?: Cents | null }[];
}

export interface LinkChoices {
  matches: Record<string, string | null | undefined>;
  parts?: Record<string, string>;
  finished?: readonly string[];
}

export interface SeenWorth {
  now: Cents;
  after: Cents;
  left: Cents;
}

export const seenOf = ({ netWorth, wholes }: ReturnType<typeof replacementFigures>): SeenWorth => ({
  now: netWorth.now,
  after: netWorth.after,
  left: Object.values(wholes).reduce((sum, w) => sum + w.leftCents, 0),
});

export const linkWorth = (read: LinkRead, { matches, parts = {}, finished }: LinkChoices) => {
  const matched = new Set(Object.values(matches));
  return replacementFigures({
    netWorthCents: read.netWorthCents,
    wholes: read.wholes.filter((w) => !matched.has(w.id)),
    accounts: read.accounts.map((a) => ({
      id: a.plaidAccount,
      cents: a.cents ?? null,
      insteadOfCents: earlierOf(read.earlierCents, matches[a.plaidAccount]),
    })),
    parts,
    chosenAll: new Set(finished),
  });
};

export const isWholeMatch = (
  whole: { cents: Cents; asOf?: IsoDate | null; counted?: { cents: Cents }[] },
  ticked: { cents: Cents | null }[],
  all: boolean,
  day: IsoDate,
): boolean => {
  const [only, ...others] = ticked;
  if (others.length > 0 || whole.counted?.length) return false;
  const cents = only?.cents ?? null;
  if (cents === null || (!all && cents < whole.cents)) return false;
  return closeAmounts(whole.cents, cents, whole.asOf ?? undefined, day);
};

export const leavesMoneyOut = (
  wholes: (Replacement["wholes"][number] & { asOf?: IsoDate | null })[],
  accounts: { id: string; cents: Cents }[],
  { matches, parts = {}, finished = [] }: LinkChoices,
  day: IsoDate,
): boolean =>
  wholes.some((whole) => {
    const ends = accounts.filter(
      (a) =>
        matches[a.id] === whole.id || (finished.includes(whole.id) && parts[a.id] === whole.id),
    );
    const short = ends.reduce((sum, a) => sum + a.cents, 0) < whole.cents;
    return ends.length > 0 && short && !isWholeMatch(whole, ends, true, day);
  });

export const closingWhenCovered = (accounts: Account[], input: ReplaceAccount): ReplaceAccount => {
  const left = accounts.find((a) => a.id === input.account)?.balanceCents;
  const fresh = (input.since ?? []).filter(
    (s) => accounts.find((a) => a.id === s.account)?.partOf !== input.account,
  );
  const taken = fresh.reduce((sum, s) => sum + s.cents, 0);
  const covered = left !== undefined && fresh.length > 0 && taken >= left;
  return { ...input, closes: input.closes || covered };
};
