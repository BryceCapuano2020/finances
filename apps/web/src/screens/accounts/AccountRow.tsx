import { type Account, accountRowName } from "@finances/core";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Sparkline } from "../../charts/Sparkline.tsx";
import { useOpenObject } from "../../hooks/useOpenObject.ts";
import { accountBalance } from "../../lib/format.ts";
import { objectPath } from "../../lib/hashRoute.ts";
import { action } from "../../telemetry/action.ts";
import { AccountLogo } from "./AccountLogo.tsx";
import { type AccountChecks, AgeCell } from "./AgeFigure.tsx";
import { NotListed } from "./NotListed.tsx";
import { RenameField, renamedTo } from "./RenameField.tsx";

export interface AccountActions extends AccountChecks {
  rename(id: string, name: string | null): void;
  setHidden(id: string, hidden: boolean, name: string): void;
}

export const AccountRow = ({
  account,
  actions,
  shownCents = account.balanceCents,
  series = [],
}: {
  account: Account;
  actions: AccountActions;
  shownCents?: number | undefined;
  series?: (number | null)[];
}) => {
  const [editing, setEditing] = useState(false);
  const pencil = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const open = useOpenObject();
  const name = accountRowName(account);
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      setTimeout(() => pencil.current?.focus(), 0);
    }
  }, [editing]);
  const finish = (next: string, byKey: boolean) => {
    restoreFocus.current = byKey;
    setEditing(false);
    const userName = renamedTo(next, name);
    if (userName !== undefined) actions.rename(account.id, userName);
  };
  return (
    <tr className={account.hidden ? "account-hidden" : undefined}>
      <th scope="row">
        <span className="account-name">
          <AccountLogo institution={account.institution} />
          {editing ? (
            <RenameField
              value={name}
              label={`Name for ${name}`}
              onSave={finish}
              onCancel={() => {
                restoreFocus.current = true;
                setEditing(false);
              }}
            />
          ) : (
            <>
              <a
                className="account-link"
                data-account-id={account.id}
                href={`#${objectPath({ kind: "account", id: account.id })}`}
                {...action("account.open")}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  open({ kind: "account", id: account.id });
                }}
              >
                {name}
              </a>
              <button
                ref={pencil}
                type="button"
                className="btn ghost icon-only"
                aria-label={`Rename ${name}`}
                onClick={() => setEditing(true)}
              >
                <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}
        </span>
        <NotListed account={account} />
      </th>
      <td className="muted institution" title={account.institution}>
        {account.institution}
      </td>
      <AgeCell account={account} checks={actions} />
      <td className="spark">
        {series.length > 1 ? (
          <Sparkline values={series} width={64} height={16} label={`${name} balance, 90 days`} />
        ) : null}
      </td>
      <td className="num r balance">{accountBalance(account, shownCents)}</td>
      <td className="r account-actions">
        <button
          type="button"
          className="btn ghost icon-only"
          aria-label={`${account.hidden ? "Show" : "Hide"} ${name}`}
          onClick={() => actions.setHidden(account.id, !account.hidden, name)}
        >
          {account.hidden ? (
            <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <EyeOff size={14} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </td>
    </tr>
  );
};
