import type { PaybackLink } from "../domain.ts";

interface Editable {
  transactions: readonly { id: string }[];
  paybackLinks?: readonly unknown[];
  unpostedIds?: unknown;
}

interface Named {
  merchant: string;
  sourceMerchant?: string;
}

/** A renamed row keeps the source's name, which is how it still finds its bill. */
export const renamed = <T extends Named>(row: T, merchant: string): T => {
  const { sourceMerchant: _, ...rest } = row;
  const source = row.sourceMerchant ?? row.merchant;
  return { ...rest, merchant, ...(merchant === source ? {} : { sourceMerchant: source }) } as T;
};

const patched = (row: { id: string }, patch: { merchant?: string }) => {
  const named =
    patch.merchant === undefined ? row : renamed(row as unknown as Named, patch.merchant);
  return { ...named, ...patch };
};

/** A snapshot as it would read after these edits, for a figure shown before they are saved. */
export const withEdits = <S extends Editable>(
  snapshot: S,
  patches: ReadonlyMap<string, object>,
  paybackLinks: readonly PaybackLink[] | undefined = snapshot.paybackLinks as PaybackLink[],
): S => {
  const { unpostedIds: _judged, ...rest } = snapshot;
  return {
    ...rest,
    ...(paybackLinks ? { paybackLinks } : {}),
    transactions: snapshot.transactions.map((t) => {
      const patch = patches.get(t.id);
      return patch ? patched(t, patch) : t;
    }),
  } as unknown as S;
};
