import { type Account, accountRowName, type IsoDate, isDebt } from "@finances/core";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Sparkline } from "../../charts/Sparkline.tsx";
import { dataAge } from "../../lib/accountData.ts";
import { formatBalance, formatCents } from "../../lib/format.ts";
import { sourceLabel } from "../../lib/labels.ts";
import { AccountLogo } from "./AccountLogo.tsx";
import { NotListed } from "./NotListed.tsx";

export interface AccountActions {
  rename(id: string, name: string | null): void;
  setHidden(id: string, hidden: boolean, name: string): void;
  today: IsoDate;
  nowMs: number;
  checkedAt(account: Account): string;
  needsSignIn(account: Account): boolean;
  linkedOn(account: Account): IsoDate | undefined;
}

const RenameField = ({
  value,
  label,
  onSave,
  onCancel,
}: {
  value: string;
  label: string;
  onSave: (name: string, byKey: boolean) => void;
  onCancel: () => void;
}) => {
  const [draft, setDraft] = useState(value);
  return (
    <input
      className="cell-input account-name-input"
      aria-label={label}
      value={draft}
      maxLength={80}
      ref={(el) => el?.focus()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onSave(draft, false)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onSave(draft, true);
        if (e.key === "Escape") onCancel();
      }}
    />
  );
};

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
  const name = accountRowName(account);
  const age = dataAge(
    account,
    actions.nowMs,
    actions.today,
    actions.checkedAt(account),
    actions.needsSignIn(account),
  );
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      setTimeout(() => pencil.current?.focus(), 0);
    }
  }, [editing]);
  const finish = (next: string, byKey: boolean) => {
    restoreFocus.current = byKey;
    setEditing(false);
    const trimmed = next.trim();
    if (trimmed === name) return;
    actions.rename(account.id, trimmed === "" ? null : trimmed);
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
                href={`#/spending/transactions?acct=${encodeURIComponent(account.id)}`}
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
      <td
        className="age num"
        title={`${sourceLabel(account.source)}, ${age.stale ? "stale" : "current"}`}
      >
        <span
          className="age-figure"
          role="img"
          aria-label={`${age.live ? "Synced" : "Imported"} ${age.figure}${age.stale ? ", stale" : ""}`}
        >
          <span className={age.stale ? "age-dot" : "age-dot clear"} />
          {age.figure}
        </span>
      </td>
      <td className="spark">
        {series.length > 1 ? (
          <Sparkline values={series} width={64} height={16} label={`${name} balance, 90 days`} />
        ) : null}
      </td>
      <td className="num r balance">
        {(isDebt(account) ? formatCents : formatBalance)(shownCents)}
      </td>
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
