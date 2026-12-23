import {
  type Account,
  accountCheckAt,
  accountRowName,
  addDays,
  isDebt,
  itemFor,
  needsSignIn,
} from "@finances/core";
import { balanceSeries, dataAge, logoFor, SPARK_DAYS } from "./account-data.ts";
import type { Sources } from "./account-sources.ts";
import type { MoneyFormat } from "./format.ts";
import { initials } from "./initials.ts";

export const balanceText = (
  money: MoneyFormat,
  account: Pick<Account, "type">,
  cents: number,
): string => (isDebt(account) ? money.formatCents : money.formatBalance)(cents);

export const accountAge = (account: Account, today: string, { banks, nowMs }: Sources) => {
  const age = dataAge(
    account,
    nowMs,
    today,
    accountCheckAt(account, banks),
    needsSignIn(account, banks),
  );
  return {
    figure: age.figure,
    stale: age.stale,
    label: `${age.live ? "Synced" : "Imported"} ${age.figure}${age.stale ? ", stale" : ""}`,
  };
};

export const spark = (account: Account, today: string, { history, banks }: Sources) => {
  const series = balanceSeries(history, account, itemFor(account, banks)?.createdAt.slice(0, 10), {
    from: addDays(today, -SPARK_DAYS),
    to: today,
    checkedOn: accountCheckAt(account, banks).slice(0, 10),
  });
  return series.length > 1 ? series : [];
};

const statement = (account: Account, banks: Sources["banks"]): "offer" | "kept" | null => {
  if (!banks.some((b) => b.institutionName === account.institution)) return null;
  if (account.source === "manual") return "kept";
  return account.source === "plaid" ? "offer" : null;
};

export const identity = (account: Account, { logos, banks }: Sources) => ({
  id: account.id,
  name: accountRowName(account),
  institution: account.institution,
  initials: initials(account.institution),
  logo: logoFor(logos, account.institution) ?? null,
  venmo: /venmo/i.test(account.institution),
  statement: statement(account, banks),
});
