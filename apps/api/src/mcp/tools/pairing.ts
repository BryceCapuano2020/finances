import {
  addDays,
  type IsoDate,
  isBankId,
  type MatchableRow,
  type PairConfidence,
  pairRows,
} from "@finances/core";
import type { DuplicateRow } from "../../db/ledger-duplicates.ts";
import type { ToolContext } from "../contract.ts";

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

const byId = (rows: DuplicateRow[]) => new Map(rows.map((r) => [r.id, r]));

const keeper = (a: DuplicateRow, b: DuplicateRow, keepAccount?: string) => {
  if (keepAccount) return b.account_id === keepAccount ? b : a;
  return isBankId(b.id) && !isBankId(a.id) ? b : a;
};

export const findPairs = async (ctx: ToolContext, scope: Scope): Promise<Pairs> => {
  const ids = [scope.account, ...(scope.other ? [scope.other] : [])];
  const rows = await ctx.ledger.duplicateRows(
    ids,
    scope.from ? addDays(scope.from, -scope.window) : undefined,
    scope.to ? addDays(scope.to, scope.window) : undefined,
  );
  const side = (r: DuplicateRow) => (scope.other ? r.account_id === scope.account : isBankId(r.id));
  const found = pairRows(
    rows.filter(side),
    rows.filter((r) => !side(r)),
    scope.window,
  );
  const rowOf = byId(rows);
  const inRange = (r: MatchableRow) =>
    (!scope.from || r.date >= scope.from) && (!scope.to || r.date <= scope.to);
  const get = (r: MatchableRow) => rowOf.get(r.id) as DuplicateRow;
  const pairs = found.pairs
    .filter((p) => inRange(p.left) || inRange(p.right))
    .map((p): Pairing => {
      const [left, right] = [get(p.left), get(p.right)];
      const keep = keeper(left, right, scope.keepAccount);
      return {
        keep,
        remove: keep === left ? right : left,
        days: p.days,
        confidence: p.confidence,
        tied_with: p.tied_with,
      };
    });
  return {
    pairs,
    only_account: found.only_left.filter(inRange).map(get),
    only_other: found.only_right.filter(inRange).map(get),
    tied_account: found.tied_left.filter(inRange).map(get),
  };
};

export const carriesOf = (remove: DuplicateRow, keep: DuplicateRow) => [
  ...(remove.hand_category ? ["category"] : []),
  ...(remove.renamed ? ["merchant"] : []),
  ...(remove.redated ? ["date"] : []),
  ...(remove.excluded ? ["count_as_spending"] : []),
  ...(remove.split ? ["split"] : []),
  ...(remove.notes ? ["notes"] : []),
  ...(remove.tags ? ["tags"] : []),
  ...(remove.reviewed && !keep.reviewed ? ["reviewed"] : []),
  ...(remove.payback ? ["payback"] : []),
  ...(remove.transfer ? ["transfer"] : []),
];

export const countsOf = (found: Pairs) => ({
  sure: found.pairs.filter((p) => p.confidence === "sure").length,
  likely: found.pairs.filter((p) => p.confidence === "likely").length,
  tied: found.pairs.filter((p) => p.confidence === "tied").length,
  only_account: found.only_account.length,
  only_other: found.only_other.length,
});
