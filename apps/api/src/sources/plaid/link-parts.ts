import {
  type Account,
  closingWhenCovered,
  type IsoDate,
  type ReplaceAccount,
} from "@finances/core";
import { namingAccounts } from "../../db/account-refs.ts";
import { firstBalances } from "../../db/first-balances.ts";
import { d1Ledger } from "../../db/ledger.ts";
import type { KeptBalance } from "./kept-balances.ts";

export interface PartChoices {
  parts?: Record<string, string>;
  finished?: string[];
}

export const replacements = (
  { parts = {}, finished = [] }: PartChoices,
  accounts: Account[],
  wholes: { id: string }[],
  picks: Map<string, string | null>,
  on: IsoDate,
): ReplaceAccount[] | null => {
  const offered = new Set(wholes.map((w) => w.id));
  const investment = new Set(
    accounts
      .filter((a) => a.type === "investment" && a.balanceMissing !== "never")
      .map((a) => a.id),
  );
  const matched = new Set(picks.values());
  const chosen = Object.entries(parts);
  const bad = ([id, whole]: [string, string]) =>
    !investment.has(id) || picks.get(id) || !offered.has(whole) || matched.has(whole);
  if (chosen.some(bad) || finished.some((id) => !Object.values(parts).includes(id))) return null;
  return [...new Set(Object.values(parts))].map((account) => ({
    account,
    parts: chosen.filter(([, whole]) => whole === account).map(([id]) => id),
    closes: finished.includes(account),
    on,
  }));
};

export const withFirstBalances = async (
  db: D1Database,
  replaced: ReplaceAccount[],
  accounts: Account[],
  kept: KeptBalance[],
): Promise<ReplaceAccount[]> => {
  const recorded = await firstBalances(
    db,
    replaced.flatMap((r) => r.parts),
  );
  const ledger = await d1Ledger(db).accounts();
  const named = await Promise.all(replaced.map((r) => namingAccounts(db, [r.account])));
  return replaced.map((input, i) =>
    closingWhenCovered(ledger, {
      ...input,
      ...named[i],
      since: input.parts.flatMap((id) => {
        const known = recorded.find((b) => b.account === id) ?? kept.find((b) => b.account === id);
        const fetched = accounts.find((a) => a.id === id);
        return (
          known ?? (fetched ? { account: id, day: input.on, cents: fetched.balanceCents } : [])
        );
      }),
    }),
  );
};
