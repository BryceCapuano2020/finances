import type { ReplaceAccount } from "../commands/replace-account.ts";
import type { Account, Cents } from "../domain.ts";

export interface Replacement {
  netWorthCents: Cents;
  wholes: { id: string; cents: Cents; counted?: { cents: Cents }[] }[];
  accounts: { id: string; cents: Cents | null; insteadOfCents?: Cents }[];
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
  for (const a of accounts) after += (a.cents ?? 0) - (a.insteadOfCents ?? 0);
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
  return { wholes: figures, netWorth: { now: netWorthCents, after } };
};

export const closingWhenCovered = (accounts: Account[], input: ReplaceAccount): ReplaceAccount => {
  const left = accounts.find((a) => a.id === input.account)?.balanceCents;
  const fresh = (input.since ?? []).filter(
    (s) => accounts.find((a) => a.id === s.account)?.partOf !== input.account,
  );
  const taken = fresh.reduce((sum, s) => sum + s.cents, 0);
  const covered = left !== undefined && fresh.length > 0 && taken >= left;
  return { ...input, closes: input.closes || covered };
};
