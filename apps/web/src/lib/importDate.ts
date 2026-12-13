import type { Snapshot, SourceName } from "@finances/core";

export const lastImportDate = (snapshot: Snapshot, source: SourceName): string | null => {
  const ids = new Set(snapshot.accounts.filter((a) => a.source === source).map((a) => a.id));
  let newest: string | null = null;
  for (const t of snapshot.transactions)
    if (ids.has(t.accountId) && (newest === null || t.date > newest)) newest = t.date;
  return newest;
};
