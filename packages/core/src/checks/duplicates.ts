import type { IsoDate } from "../domain.ts";
import {
  DUPLICATE_WINDOW_DAYS,
  type DuplicateRow,
  duplicateMatches,
  type ImportedRange,
  type MergedImport,
} from "../sync/duplicates.ts";

export interface DuplicateCounts {
  sure: number;
  likely: number;
}

export const duplicateCounts = (
  rows: DuplicateRow[],
  merged: MergedImport[],
  ranges: ImportedRange[],
  neverPosted: ReadonlySet<string>,
  from: IsoDate,
): Map<string, DuplicateCounts> =>
  new Map(
    duplicateMatches(rows, merged, ranges, DUPLICATE_WINDOW_DAYS, neverPosted).map((account) => {
      const recent = account.found.filter(
        (f) => f.pair.left.date >= from || f.pair.right.date >= from,
      );
      const sure = recent.filter((f) => f.sure).length;
      return [account.accountId, { sure, likely: recent.length - sure }];
    }),
  );
