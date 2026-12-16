export interface Entry {
  key: string;
  row: boolean;
  cutAfter: boolean;
}

const cutFrom = (entries: Entry[], start: number): number => {
  for (let i = start; i < entries.length; i++) if (entries[i]?.cutAfter) return i + 1;
  return entries.length;
};

const countedCut = (entries: Entry[], count: number): number => {
  let rows = 0;
  for (let i = 0; i < entries.length; i++) {
    if (!entries[i]?.row) continue;
    rows += 1;
    if (rows >= count) return cutFrom(entries, i);
  }
  return entries.length;
};

export const renderedPrefix = (
  entries: Entry[],
  count: number,
  keepKeys: Iterable<string>,
): number => {
  const keep = new Set(keepKeys);
  let end = countedCut(entries, count);
  for (let i = end; i < entries.length && keep.size > 0; i++) {
    if (!keep.has(entries[i]?.key ?? "")) continue;
    end = cutFrom(entries, i);
    keep.delete(entries[i]?.key ?? "");
  }
  while (end > 0 && !entries[end - 1]?.row) end -= 1;
  return end;
};
