import { MAX_MERGE_PAIRS } from "../commands/merge-transactions.ts";
import type { DuplicatePair, DuplicateRef, Duplicates } from "../sync/duplicates.ts";
import { shownCents, sumCents } from "./rounding.ts";

export interface DuplicateAccount {
  accountId: string;
  pairs: DuplicatePair[];
}

export interface DuplicatesView {
  count: number;
  totalCents: number;
  tiedCount: number;
  sure: DuplicateAccount[];
  tied: DuplicateAccount[];
}

const newestFirst = (pairs: DuplicatePair[]) =>
  [...pairs].sort((a, b) => b.keep.date.localeCompare(a.keep.date));

export const duplicatesView = (found: Duplicates, whole: boolean): DuplicatesView => {
  const listed = (key: "pairs" | "tied"): DuplicateAccount[] =>
    found.groups
      .filter((g) => g[key].length)
      .map((g) => ({ accountId: g.accountId, pairs: newestFirst(g[key]) }));
  const [sure, tied] = [listed("pairs"), listed("tied")];
  const pairs = sure.flatMap((a) => a.pairs);
  return {
    count: pairs.length,
    totalCents: sumCents(pairs.map((p) => shownCents(p.amountCents, whole))),
    tiedCount: tied.reduce((n, a) => n + a.pairs.length, 0),
    sure,
    tied,
  };
};

export const selectedDuplicates = (
  view: DuplicatesView,
  choices: ReadonlyMap<string, boolean>,
  whole: boolean,
): { refs: DuplicateRef[]; totalCents: number } => {
  const picked = (accounts: DuplicateAccount[], byDefault: boolean) =>
    accounts.flatMap((a) => a.pairs).filter((p) => choices.get(p.removeId) ?? byDefault);
  const pairs = [...picked(view.sure, true), ...picked(view.tied, false)].slice(0, MAX_MERGE_PAIRS);
  return {
    refs: pairs.map(({ keepId, removeId }) => ({ keepId, removeId })),
    totalCents: sumCents(pairs.map((p) => shownCents(p.amountCents, whole))),
  };
};

export const withoutDuplicates = (found: Duplicates, gone: ReadonlySet<string>): Duplicates => {
  const kept = (pairs: DuplicatePair[]) => pairs.filter((p) => !gone.has(p.removeId));
  const groups = found.groups
    .map((g) => ({ ...g, pairs: kept(g.pairs), tied: kept(g.tied) }))
    .filter((g) => g.pairs.length || g.tied.length);
  return { ...found, groups };
};
