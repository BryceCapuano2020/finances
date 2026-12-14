import type { Account } from "@finances/core";
import { CreditCard, FileText, Landmark, Trash2, TrendingUp } from "lucide-react";
import { Chip } from "../../components/Chip.tsx";

const iconFor = (type: Account["type"]) =>
  type === "credit" ? CreditCard : type === "investment" ? TrendingUp : Landmark;

export const AccountsPanel = ({
  accounts,
  onKeep,
  onRemove,
}: {
  accounts: Account[];
  onKeep: (account: Account) => void;
  onRemove: () => void;
}) => (
  <div className="alist">
    {accounts.map((a) => {
      const Icon = iconFor(a.type);
      return (
        <div className="ar" key={a.id}>
          <div className="ar-name">
            <span className="px-ico sm">
              <Icon aria-hidden="true" strokeWidth={2} />
            </span>
            <span>{a.name}</span>
            {a.mask ? <span className="ar-mask">{a.mask}</span> : null}
          </div>
          {a.source === "manual" ? (
            <Chip>
              <FileText aria-hidden="true" strokeWidth={2} />
              By statement
            </Chip>
          ) : (
            <button type="button" className="px-link" onClick={() => onKeep(a)}>
              <FileText aria-hidden="true" strokeWidth={2} />
              Keep by statement
            </button>
          )}
        </div>
      );
    })}
    <div className="ar-foot">
      <button type="button" className="px-link" onClick={onRemove}>
        <Trash2 aria-hidden="true" strokeWidth={2} />
        Remove bank
      </button>
    </div>
  </div>
);
