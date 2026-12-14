import { type Account, accountRowName, type IsoDate } from "@finances/core";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shortDate } from "../../lib/dates.ts";
import { formatCents } from "../../lib/format.ts";
import { sourceLabel } from "../../lib/labels.ts";
import { isStale } from "../../lib/networth.ts";
import { AccountLogo } from "./AccountLogo.tsx";

export interface AccountActions {
  rename(id: string, name: string | null): void;
  setHidden(id: string, hidden: boolean, name: string): void;
  today: IsoDate;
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
}: {
  account: Account;
  actions: AccountActions;
  shownCents?: number | undefined;
}) => {
  const [editing, setEditing] = useState(false);
  const pencil = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const name = accountRowName(account);
  const stale = isStale(account, actions.today);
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
              {stale ? (
                <span className="account-stale">
                  <span className="caution small">Stale</span>
                  <span className="num muted small">
                    {shortDate(account.updatedAt.slice(0, 10))}
                  </span>
                </span>
              ) : null}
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
      </th>
      <td className="muted institution">{account.institution}</td>
      <td className="muted source">{sourceLabel(account.source)}</td>
      <td className="num r balance">{formatCents(shownCents)}</td>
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
