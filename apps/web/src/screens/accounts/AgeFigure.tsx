import type { Account, IsoDate } from "@finances/core";
import { dataAge } from "../../lib/accountData.ts";
import { sourceLabel } from "../../lib/labels.ts";

export interface AccountChecks {
  today: IsoDate;
  nowMs: number;
  checkedAt(account: Account): string;
  needsSignIn(account: Account): boolean;
  linkedOn(account: Account): IsoDate | undefined;
}

const ageOf = (account: Account, checks: AccountChecks) =>
  dataAge(
    account,
    checks.nowMs,
    checks.today,
    checks.checkedAt(account),
    checks.needsSignIn(account),
  );

const titleOf = (account: Account, stale: boolean): string =>
  `${sourceLabel(account.source)}, ${stale ? "stale" : "current"}`;

export const AgeFigure = ({ account, checks }: { account: Account; checks: AccountChecks }) => {
  const age = ageOf(account, checks);
  return (
    <span
      className="age-figure num"
      role="img"
      title={titleOf(account, age.stale)}
      aria-label={`${age.live ? "Synced" : "Imported"} ${age.figure}${age.stale ? ", stale" : ""}`}
    >
      <span className={age.stale ? "age-dot" : "age-dot clear"} />
      {age.figure}
    </span>
  );
};

export const AgeCell = ({ account, checks }: { account: Account; checks: AccountChecks }) => (
  <td className="age num" title={titleOf(account, ageOf(account, checks).stale)}>
    <AgeFigure account={account} checks={checks} />
  </td>
);
