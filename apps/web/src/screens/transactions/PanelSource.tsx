import { accountDisplayName } from "@finances/core";
import { useData } from "../../data.tsx";
import type { Transaction } from "../../lib/merchant.ts";

/** Where the charge came from: the account, and the bank's own line for it. */
export const PanelSource = ({ tx }: { tx: Transaction }) => {
  const { allAccounts } = useData();
  const account = allAccounts.find((a) => a.id === tx.accountId);
  return (
    <dl className="panel-source">
      {account ? (
        <div>
          <dt>Account</dt>
          <dd>{accountDisplayName(account)}</dd>
        </div>
      ) : null}
      {tx.rawDescription ? (
        <div>
          <dt>Bank text</dt>
          <dd title={tx.rawDescription}>{tx.rawDescription}</dd>
        </div>
      ) : null}
    </dl>
  );
};
