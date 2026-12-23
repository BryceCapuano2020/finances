import { accountDisplayName, type Snapshot, type Transaction, withDefaults } from "@finances/core";
import type { Input } from "../input.ts";

export interface ViewContext {
  snapshot: Snapshot;
  today: string;
  older?: Transaction[];
}

export type View = (context: ViewContext, params: Input) => object;

export const moneyOptions = ({ snapshot }: ViewContext) => ({
  cents: withDefaults(snapshot.preferences ?? {}).showCents,
});

const shown = new WeakMap<Snapshot, Snapshot>();

export const presented = ({ snapshot }: ViewContext): Snapshot => {
  const known = shown.get(snapshot);
  if (known) return known;
  const next = {
    ...snapshot,
    accounts: snapshot.accounts
      .filter((a) => !a.hidden)
      .map((a) => ({ ...a, sourceName: a.name, name: accountDisplayName(a) })),
  };
  shown.set(snapshot, next);
  return next;
};
