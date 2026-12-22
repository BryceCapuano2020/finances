import {
  addDays,
  duplicateMatches,
  type IsoDate,
  isBankId,
  type MatchableRow,
  neverPostedIds,
  type PairConfidence,
  pairRows,
} from "@finances/core";
import type { DuplicateRow, LedgerDuplicates } from "../db/ledger-duplicates.ts";
import type { LedgerReads } from "../db/ledger-read.ts";

interface Pairing {
  keep: DuplicateRow;
  remove: DuplicateRow;
  days: number;
  confidence: PairConfidence;
  tied_with: string[];
}

export interface Pairs {
  pairs: Pairing[];
  only_account: DuplicateRow[];
  only_other: DuplicateRow[];
  tied_account: DuplicateRow[];
}

interface Scope {
  account: string;
  other?: string | undefined;
  keepAccount?: string | undefined;
  from?: IsoDate | undefined;
  to?: IsoDate | undefined;
  window: number;
}

export type DuplicateReads = LedgerDuplicates & Pick<LedgerReads, "snapshot">;

export const neverPostedRows = async (ledger: DuplicateReads) =>
  neverPostedIds(await ledger.snapshot("0000-01-01", "9999-12-31"));

const byId = (rows: DuplicateRow[]) => new Map(rows.map((r) => [r.id, r]));

const keeper = (a: DuplicateRow, b: DuplicateRow, keepAccount?: string) => {
  if (keepAccount) return b.account_id === keepAccount ? b : a;
  return isBankId(b.id) && !isBankId(a.id) ? b : a;
};

const pairAccounts = async (ledger: LedgerDuplicates, scope: Scope, other: string) => {
  const rows = await ledger.duplicateRows(
    [scope.account, other],
    scope.from ? addDays(scope.from, -scope.window) : undefined,
    scope.to ? addDays(scope.to, scope.window) : undefined,
  );
  const side = (r: DuplicateRow) => r.account_id === scope.account;
  const found = pairRows(
    rows.filter(side),
    rows.filter((r) => !side(r)),
    scope.window,
  );
  const rowOf = byId(rows);
  const get = (r: MatchableRow) => rowOf.get(r.id) as DuplicateRow;
  return {
    pairs: found.pairs.map((p): Pairing => {
      const [left, right] = [get(p.left), get(p.right)];
      const keep = keeper(left, right, scope.keepAccount);
      return {
        keep,
        remove: keep === left ? right : left,
        days: p.days,
        confidence: p.confidence,
        tied_with: p.tied_with,
      };
    }),
    only_account: found.only_left.map(get),
    only_other: found.only_right.map(get),
    tied_account: found.tied_left.map(get),
  };
};

const pairSources = async (ledger: DuplicateReads, scope: Scope) => {
  const rows = await ledger.duplicateRows([scope.account]);
  const matches = duplicateMatches(
    rows,
    await ledger.mergedImports(),
    await ledger.importedRanges(),
    scope.window,
    await neverPostedRows(ledger),
  ).flatMap((m) => m.found);
  const rowOf = byId(rows);
  const pairs = matches.map(({ pair, sure }): Pairing => {
    return {
      keep: rowOf.get(pair.left.id) as DuplicateRow,
      remove: rowOf.get(pair.right.id) as DuplicateRow,
      days: pair.days,
      confidence: sure ? "sure" : "tied",
      tied_with: pair.tied_with,
    };
  });
  const used = new Set(pairs.flatMap((p) => [p.keep.id, p.remove.id]));
  const spare = rows.filter((r) => !used.has(r.id));
  return {
    pairs,
    only_account: spare.filter((r) => isBankId(r.id)),
    only_other: spare.filter((r) => !isBankId(r.id)),
    tied_account: [],
  };
};

export const findPairs = async (ledger: DuplicateReads, scope: Scope): Promise<Pairs> => {
  const found = scope.other
    ? await pairAccounts(ledger, scope, scope.other)
    : await pairSources(ledger, scope);
  const inRange = (r: MatchableRow) =>
    (!scope.from || r.date >= scope.from) && (!scope.to || r.date <= scope.to);
  return {
    pairs: found.pairs
      .filter((p) => inRange(p.keep) || inRange(p.remove))
      .sort((a, b) => a.keep.date.localeCompare(b.keep.date) || a.keep.id.localeCompare(b.keep.id)),
    only_account: found.only_account.filter(inRange),
    only_other: found.only_other.filter(inRange),
    tied_account: found.tied_account.filter(inRange),
  };
};

export const countsOf = (found: Pairs) => ({
  sure: found.pairs.filter((p) => p.confidence === "sure").length,
  likely: found.pairs.filter((p) => p.confidence === "likely").length,
  tied: found.pairs.filter((p) => p.confidence === "tied").length,
  only_account: found.only_account.length,
  only_other: found.only_other.length,
});
