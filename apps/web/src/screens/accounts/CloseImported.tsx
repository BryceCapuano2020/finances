import { type Account, closingWorth } from "@finances/core";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { NetWorth, shownChange, signedChange } from "../../components/NetWorth.tsx";
import { CloseButton } from "./CloseButton.tsx";
import { useCloseAccount } from "./useCloseAccount.ts";

export const CloseImported = ({
  account,
  accounts,
  onClosed,
}: {
  account: Account;
  accounts: Account[];
  onClosed?: (() => void) | undefined;
}) => {
  const close = useCloseAccount(account);
  const [asking, setAsking] = useState(false);
  const worth = closingWorth(accounts, account.id);
  const change = shownChange(worth.now, worth.after);
  if (!asking)
    return (
      <div>
        <CloseButton account={account} className="btn" onPress={() => setAsking(true)} />
      </div>
    );
  return (
    <div className="close-imported">
      <NetWorth {...worth} />
      <div>
        <Button onClick={() => setAsking(false)}>Cancel</Button>
        <Button
          variant="primary"
          onClick={(e) => {
            if (e.detail > 1) return;
            close();
            onClosed?.();
          }}
        >
          {change ? `Confirm close ${signedChange(change)}` : "Confirm close"}
        </Button>
      </div>
    </div>
  );
};
