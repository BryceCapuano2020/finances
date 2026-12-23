const KEY = "finances-backfill";

export const netWorthPath = (from: string, to: string, backfill?: boolean): string =>
  `/api/net-worth?from=${from}&to=${to}&backfill=${backfill === undefined ? "saved" : backfill ? 1 : 0}`;

export const netWorthByAccountPath = (from: string, to: string, backfill?: boolean): string =>
  `${netWorthPath(from, to, backfill)}&accounts=1`;

export const forgetBackfillChoice = (store: Pick<Storage, "removeItem">): void =>
  store.removeItem(KEY);

export const moveBackfillChoice = (
  store: Pick<Storage, "getItem" | "removeItem">,
  save: (on: false) => Promise<unknown>,
): Promise<void> | null => {
  const kept = store.getItem(KEY);
  if (kept === null) return null;
  const saved = kept === "false" ? save(false) : Promise.resolve();
  return saved.then(
    () => forgetBackfillChoice(store),
    () => undefined,
  );
};
