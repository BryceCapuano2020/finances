import {
  type Account,
  type AccountType,
  accountMask,
  accountRowName,
  formatBalance,
  formatCents,
  groupAccounts,
  isDebt,
  isImportedTotal,
  type MoneyOptions,
  roomFigures,
} from "@finances/core";
import { text } from "../input.ts";
import { moneyOptions, type View, type ViewContext } from "./context.ts";

const TYPES: Record<AccountType, string> = {
  cash: "Cash",
  investment: "Investments",
  credit: "Credit cards",
  loan: "Loans",
  other: "Other",
};

const netWorthCents = ({ snapshot, today }: ViewContext) => {
  const balancesOnly = { ...snapshot, transactions: [], budget: [], recurring: [], schedule: [] };
  return roomFigures(balancesOnly, today).wealth.netWorthCents;
};

const listed = ({ snapshot }: ViewContext): Account[] =>
  snapshot.accounts.filter((a) => !a.hidden && !a.closedOn && !isImportedTotal(a));

const line = (a: Account, options: MoneyOptions) => ({
  id: a.id,
  name: accountRowName(a),
  institution: a.institution,
  balance: (isDebt(a) ? formatCents : formatBalance)(a.balanceCents, options),
});

export const firstAccount = (context: ViewContext) => listed(context)[0];

export const wealth: View = (context) => {
  const options = moneyOptions(context);
  const real = listed(context);
  return {
    netWorth: formatBalance(netWorthCents(context), options),
    groups: Object.entries(TYPES).flatMap(([type, title]) => {
      const { assets, debts } = groupAccounts(real.filter((a) => a.type === type));
      const accounts = [...assets, ...debts].map((a) => line(a, options));
      return accounts.length ? [{ title, accounts }] : [];
    }),
  };
};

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

export const account: View = (context, params) => {
  const id = text(params, "id");
  const found = context.snapshot.accounts.find((a) => a.id === id);
  if (!found) return { account: null };
  return {
    account: {
      ...line(found, moneyOptions(context)),
      type: TYPES[found.type],
      subtype: found.subtype,
      mask: accountMask(found) ?? null,
    },
  };
};
