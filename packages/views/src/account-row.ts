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
import { shortDate } from "./dates.ts";
import type { MoneyFormat } from "./format.ts";
import { initials } from "./initials.ts";

export const balanceText = (
  money: MoneyFormat,
  account: Pick<Account, "type" | "balanceMissing">,
  cents: number,
): string => {
  if (account.balanceMissing === "never") return "-";
  return (isDebt(account) ? money.formatCents : money.formatBalance)(cents);
};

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

const balances = (account: Account, today: string, { history, banks }: Sources) => {
  const series = balanceSeries(history, account, itemFor(account, banks)?.createdAt.slice(0, 10), {
    from: addDays(today, -SPARK_DAYS),
    to: today,
    checkedOn: accountCheckAt(account, banks).slice(0, 10),
  });
  return series.length > 1 ? series : [];
};

const sparkLabel = (
  money: MoneyFormat,
  account: Account,
  today: string,
  series: (number | null)[],
): string | null => {
  const known = series.flatMap((cents, i) =>
    cents === null
      ? []
      : `${shortDate(addDays(today, i - SPARK_DAYS))} ${balanceText(money, account, cents)}`,
  );
  return known.length > 1 ? `Balance, ${known[0]} to ${known.at(-1)}` : null;
};

export const spark = (money: MoneyFormat, account: Account, today: string, feed: Sources) => {
  const series = balances(account, today, feed);
  return { spark: series, sparkLabel: sparkLabel(money, account, today, series) };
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
