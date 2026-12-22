import type { Account } from "@finances/core";
import { CreditCard, FileText, Landmark, Plus, Trash2, TrendingUp } from "lucide-react";
import { Chip } from "../../components/Chip.tsx";
import { useFocusReplacement } from "../../lib/useFocusReplacement.ts";
import { NotListed } from "../accounts/NotListed.tsx";

const iconFor = (type: Account["type"]) =>
  type === "credit" ? CreditCard : type === "investment" ? TrendingUp : Landmark;

export const AccountsPanel = ({
  accounts,
  onKeep,
  onRemove,
  add,
}: {
  accounts: Account[];
  onKeep: (account: Account) => void;
  onRemove: () => void;
  /** Absent while the bank is still being linked. */
  add: { run: () => void; unavailable: boolean; title: string | undefined } | undefined;
}) => {
  const chip = useFocusReplacement<string>();
  return (
    <div className="px-alist">
      {accounts.map((a) => {
        const Icon = iconFor(a.type);
        return (
          <div className="px-ar" key={a.id}>
            <div className="px-ar-name">
              <span className="px-ico sm">
                <Icon aria-hidden="true" strokeWidth={2} />
              </span>
              <span>{a.name}</span>
              {a.mask ? <span className="px-ar-mask">{a.mask}</span> : null}
            </div>
            <NotListed account={a} />
            {a.source === "manual" ? (
              <Chip focusRef={chip.ref(a.id)}>
                <FileText aria-hidden="true" strokeWidth={2} />
                By statement
              </Chip>
            ) : (
              <button
                type="button"
                className="px-link"
                onClick={() => {
                  chip.arm(a.id);
                  onKeep(a);
                }}
              >
                <FileText aria-hidden="true" strokeWidth={2} />
                Keep by statement
              </button>
            )}
          </div>
        );
      })}
      <div className="px-ar-foot">
        {add ? (
          <button
            type="button"
            className="px-link add"
            aria-disabled={add.unavailable}
            title={add.title}
            onClick={add.run}
          >
            <Plus aria-hidden="true" strokeWidth={2} />
            Add account
          </button>
        ) : null}
        <button type="button" className="px-link" onClick={onRemove}>
          <Trash2 aria-hidden="true" strokeWidth={2} />
          Remove bank
        </button>
      </div>
    </div>
  );
};
