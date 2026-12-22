import { addDays } from "../dates.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import type { Account, AccountType, DatedBalance, IsoDate } from "../domain.ts";

/** Synthetic: a year of imported daily totals, then 90 days of accounts, overlapping on one day. */
export const IMPORTED_TODAY: IsoDate = DEMO_TODAY;
export const IMPORTED_SWITCH: IsoDate = addDays(IMPORTED_TODAY, -90);
const TOTAL_DAYS = 365;
const DAYS_SINCE = 90;

const account = (
  id: string,
  type: AccountType,
  balanceCents: number,
  extra: Partial<Account> = {},
): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Example Bank",
  type,
  subtype: "",
  balanceCents,
  updatedAt: `${IMPORTED_TODAY}T08:00:00Z`,
  ...extra,
});

const imported = (kind: "assets" | "liabilities", balanceCents: number): Account =>
  account(`monarch:history-${kind}`, "other", balanceCents, {
    source: "monarch",
    institution: "Monarch",
    subtype: "History",
    closedOn: IMPORTED_SWITCH,
  });

const daily = (accountId: string, from: IsoDate, count: number, cents: (i: number) => number) =>
  Array.from(
    { length: count },
    (_, i): DatedBalance => ({ accountId, date: addDays(from, i), balanceCents: cents(i) }),
  );

export const importedHistory = (): { accounts: Account[]; balances: DatedBalance[] } => {
  const start = addDays(IMPORTED_SWITCH, -TOTAL_DAYS);
  const assets = (i: number) => 2_000_000 + i * 2_000;
  const owed = (i: number) => -600_000 + i * 500;
  return {
    accounts: [
      imported("assets", assets(TOTAL_DAYS)),
      imported("liabilities", owed(TOTAL_DAYS)),
      account("cash", "cash", 1_000_000),
      account("brokerage", "investment", 2_200_000),
      account("card", "credit", -400_000),
    ],
    balances: [
      ...daily("monarch:history-assets", start, TOTAL_DAYS + 1, assets),
      ...daily("monarch:history-liabilities", start, TOTAL_DAYS + 1, owed),
      ...daily("cash", IMPORTED_SWITCH, DAYS_SINCE + 1, (i) => 910_000 + i * 1_000),
      ...daily("brokerage", IMPORTED_SWITCH, DAYS_SINCE + 1, (i) => 1_840_000 + i * 4_000),
      ...daily("card", IMPORTED_SWITCH, DAYS_SINCE + 1, (i) => -490_000 + i * 1_000),
    ],
  };
};
