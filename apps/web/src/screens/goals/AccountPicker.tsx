import { type Account, accountDisplayName, formatDollars } from "@finances/core";

export const AccountPicker = ({
  accounts,
  linked,
  onToggle,
  savedCents,
  manual,
}: {
  accounts: Account[];
  linked: string[];
  onToggle: (id: string) => void;
  savedCents: number;
  manual: React.ReactNode;
}) => (
  <div className="goal-accounts">
    <span className="goal-accounts-title">Accounts</span>
    <ul>
      {accounts.map((a) => {
        const name = accountDisplayName(a);
        return (
          <li key={a.id}>
            <label className="goal-account">
              <input
                type="checkbox"
                aria-label={name}
                checked={linked.includes(a.id)}
                onChange={() => onToggle(a.id)}
              />
              <span className="goal-account-name">{name}</span>
              <span className="num">{formatDollars(a.balanceCents)}</span>
            </label>
          </li>
        );
      })}
    </ul>
    <div className="goal-saved">
      <span>Saved so far</span>
      {linked.length === 0 ? manual : <span className="num">{formatDollars(savedCents)}</span>}
    </div>
  </div>
);
