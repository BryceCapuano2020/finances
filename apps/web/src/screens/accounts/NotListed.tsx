import type { Account } from "@finances/core";
import { CircleSlash } from "lucide-react";
import { Chip } from "../../components/Chip.tsx";
import { CloseButton } from "./CloseButton.tsx";
import { useCloseAccount } from "./useCloseAccount.ts";

/** The mark on an account the bank has left out of its answers, with the way to close it. */
export const NotListed = ({ account }: { account: Account }) => {
  const close = useCloseAccount(account);
  if (!account.bankLastReportedOn) return null;
  return (
    <span className="not-listed">
      <Chip tone="caution">
        <CircleSlash aria-hidden="true" strokeWidth={2} />
        Not listed by bank
      </Chip>
      <CloseButton account={account} onPress={close} />
    </span>
  );
};
