import { type Account, accountDisplayName, formatCents } from "@finances/core";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { useState } from "react";
import { sourceLabel } from "../../lib/labels.ts";
import { AccountLogo } from "./AccountLogo.tsx";

export interface AccountActions {
  rename(id: string, name: string | null): void;
  setHidden(id: string, hidden: boolean): void;
  live: boolean;
  reconnect(account: Account): (() => void) | null;
}

const RenameField = ({
  value,
  label,
  onSave,
  onCancel,
}: {
  value: string;
  label: string;
  onSave: (name: string) => void;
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
      onBlur={() => onSave(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onSave(draft);
        if (e.key === "Escape") onCancel();
      }}
    />
  );
};

export const AccountRow = ({ account, actions }: { account: Account; actions: AccountActions }) => {
  const [editing, setEditing] = useState(false);
  const name = accountDisplayName(account);
  const reconnect = actions.reconnect(account);
  const finish = (next: string) => {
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
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <span>{name}</span>
              <button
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
      <td className={`num r balance ${account.balanceCents < 0 ? "neg" : ""}`}>
        {formatCents(account.balanceCents)}
      </td>
      <td className="r account-actions">
        {reconnect ? (
          <button type="button" className="btn ghost" disabled={!actions.live} onClick={reconnect}>
            Reconnect
          </button>
        ) : null}
        <button
          type="button"
          className="btn ghost icon-only"
          aria-label={`${account.hidden ? "Show" : "Hide"} ${name}`}
          onClick={() => actions.setHidden(account.id, !account.hidden)}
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
