// True when the second query only adds to the search text of the first, with every other filter
// the same. The rows already loaded hold every match for such a query, so the local filter answers
// it at once and the request that follows only refreshes them.
export const onlyTextNarrowed = (before: string, after: string): boolean => {
  const a = new URLSearchParams(before);
  const b = new URLSearchParams(after);
  const was = (a.get("text") ?? "").toLowerCase();
  const now = (b.get("text") ?? "").toLowerCase();
  if (now === was || !now.includes(was)) return false;
  a.delete("text");
  b.delete("text");
  a.sort();
  b.sort();
  return a.toString() === b.toString();
};
