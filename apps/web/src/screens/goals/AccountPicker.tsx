import type { Account } from "@finances/core";
import { formatDollars } from "../../lib/format.ts";

export const AccountPicker = ({
  accounts,
  linked,
  onToggle,
  savedCents,
  manual,
  taken,
}: {
  accounts: Account[];
  linked: string[];
  onToggle: (id: string) => void;
  savedCents: number;
  manual: React.ReactNode;
  taken: Map<string, string>;
}) => (
  <div className="goal-accounts">
    <span className="goal-accounts-title">Accounts</span>
    <ul>
      {accounts.map((a) => {
        const { name } = a;
        const owner = taken.get(a.id);
        const isLinked = linked.includes(a.id);
        return (
          <li key={a.id}>
            <label className="goal-account">
              <input
                type="checkbox"
                aria-label={name}
                checked={isLinked}
                disabled={!!owner && !isLinked}
                onChange={() => onToggle(a.id)}
              />
              <span className="goal-account-name">
                {name}
                {owner ? <span className="muted small"> {owner}</span> : null}
              </span>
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
