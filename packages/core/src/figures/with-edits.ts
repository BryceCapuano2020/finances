import type { PaybackLink } from "../domain.ts";

interface Editable {
  transactions: readonly { id: string }[];
  paybackLinks?: readonly unknown[];
  unpostedIds?: unknown;
}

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
      return patch ? { ...t, ...patch } : t;
    }),
  } as unknown as S;
};
