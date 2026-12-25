import {
  type Account,
  accountRowName,
  formatBalance,
  formatCents,
  isDebt,
  isImportedTotal,
  type MoneyOptions,
} from "@finances/core";
import { moneyOptions, type View, type ViewContext } from "./context.ts";

const listed = ({ snapshot }: ViewContext): Account[] =>
  snapshot.accounts.filter((a) => !a.hidden && !a.closedOn && !isImportedTotal(a));

const line = (a: Account, options: MoneyOptions) => ({
  id: a.id,
  name: accountRowName(a),
  institution: a.institution,
  balance:
    a.balanceMissing === "never"
      ? "-"
      : (isDebt(a) ? formatCents : formatBalance)(a.balanceCents, options),
});

export const firstAccount = (context: ViewContext) => listed(context)[0];

export const accounts: View = (context) => {
  const options = moneyOptions(context);
  const real = listed(context);
  const institutions = [...new Set(real.map((a) => a.institution))].sort();
  return {
    groups: institutions.map((title) => ({
      title,
      accounts: real.filter((a) => a.institution === title).map((a) => line(a, options)),
    })),
  };
};
