const KEY = "finances-backfill";

export const netWorthPath = (from: string, to: string, backfill: boolean): string =>
  `/api/net-worth?from=${from}&to=${to}${backfill ? "&backfill=1" : ""}`;

/** The points the change figure needs: each one split by account. */
export const netWorthByAccountPath = (from: string, to: string, backfill: boolean): string =>
  `${netWorthPath(from, to, backfill)}&accounts=1`;

type Store = Pick<Storage, "getItem" | "setItem">;

export const readBackfill = (store: Store): boolean => store.getItem(KEY) !== "false";

export const writeBackfill = (store: Store, on: boolean): void => store.setItem(KEY, String(on));
