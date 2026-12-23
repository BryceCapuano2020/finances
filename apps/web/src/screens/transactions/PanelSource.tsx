import { type Account, accountLead, accountRowName } from "@finances/core";
import { useData } from "../../data.tsx";
import { useOpenObject } from "../../hooks/useOpenObject.ts";
import { objectOfPath, objectPath, panelObject } from "../../lib/hashRoute.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { useLocation } from "../../router.ts";
import { action } from "../../telemetry/action.ts";

const AccountName = ({ account }: { account: Account }) => {
  const open = useOpenObject();
  const { path, params } = useLocation();
  const name = accountRowName(account);
  const here = objectOfPath(path) ?? panelObject(params);
  if (account.closedOn || (here?.kind === "account" && here.id === account.id)) return name;
  const target = { kind: "account" as const, id: account.id };
  return (
    <a
      data-open-account
      href={`#${objectPath(target)}`}
      {...action("account.open")}
      onClick={(e) => {
        if (objectOfPath(path) || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        open(target);
      }}
    >
      <span>{name}</span>
    </a>
  );
};

export const PanelSource = ({ tx }: { tx: Transaction }) => {
  const { allAccounts } = useData();
  const lead = accountLead(allAccounts, tx.accountId);
  const account = allAccounts.find((a) => a.id === lead);
  return (
    <dl className="panel-source">
      {account ? (
        <div>
          <dt>Account</dt>
          <dd>
            <AccountName account={account} />
          </dd>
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
