import type { Account } from "@finances/core";
import { accountRowName } from "@finances/core";
import { useData } from "../../data.tsx";

export const CloseButton = ({
  account,
  className = "btn ghost",
  onPress,
}: {
  account: Account;
  className?: string;
  onPress: () => void;
}) => {
  const { demo } = useData();
  return (
    <button
      type="button"
      className={className}
      aria-label={`Close account ${accountRowName(account)}`}
      aria-disabled={demo}
      title={demo ? "Not in demo" : undefined}
      onClick={() => demo || onPress()}
    >
      Close account
    </button>
  );
};
