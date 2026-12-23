const merged = new Map<string, string>();

export const recordMerge = (from: string, into: string): void => {
  merged.set(from, into);
};

export const forgetMerge = (from: string): void => {
  merged.delete(from);
};

export const mergedInto = (id: string): string | undefined => {
  let at = merged.get(id);
  for (let hops = 0; at && merged.has(at) && hops < merged.size; hops++) at = merged.get(at);
  return at;
};

/** Moves a row out of a category that was merged away, unless it has come back. */
export const inMergedCategory = <
  T extends { categoryId: string | null; splits?: { categoryId: string | null }[] | undefined },
>(
  row: T,
  categories: readonly { id: string }[],
): T => {
  if (!merged.size) return row;
  const now = (id: string | null) =>
    !id || categories.some((c) => c.id === id) ? id : (mergedInto(id) ?? id);
  const splits = row.splits?.map((s) => ({ ...s, categoryId: now(s.categoryId) }));
  return { ...row, categoryId: now(row.categoryId), ...(splits ? { splits } : {}) };
};
