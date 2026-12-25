import type { BankHit } from "@finances/core";
import { type ReactNode, useCallback } from "react";
import { FitText } from "../../components/FitText.tsx";
import { useData } from "../../data.tsx";
import type { Transaction } from "../../lib/merchant.ts";
import { type RowTitle, rowTitle } from "../../lib/merchant.ts";
import { VenmoMark } from "./MerchantLogo.tsx";

export const useRowTitle = (tx: Transaction): RowTitle => {
  const { allAccounts } = useData();
  return rowTitle(tx, allAccounts.find((a) => a.id === tx.accountId)?.institution);
};

export const useChargeTitle = (): ((tx: Transaction) => string) => {
  const { allAccounts } = useData();
  return useCallback(
    (tx) => rowTitle(tx, allAccounts.find((a) => a.id === tx.accountId)?.institution).title,
    [allAccounts],
  );
};

export const TxTitle = ({
  tx,
  heading = false,
  className = "",
  hit,
}: {
  tx: Transaction;
  heading?: boolean;
  className?: string;
  hit?: BankHit | undefined;
}) => {
  const { title, memo } = useRowTitle(tx);
  return (
    <span className={`merchant-stack ${className}`}>
      <FitText as={heading ? "h2" : "span"} className="merchant-name" text={title} />
      {hit ? (
        <span className="merchant-memo bank-hit muted small">
          {hit.before}
          <mark>{hit.match}</mark>
          {hit.after}
        </span>
      ) : memo ? (
        <span className="merchant-memo muted small">{memo}</span>
      ) : null}
    </span>
  );
};

export const TxFitName = ({ tx, className }: { tx: Transaction; className: string }) => (
  <FitText className={className} text={useRowTitle(tx).title} />
);

export const TxName = ({ tx }: { tx: Transaction }) => <>{useRowTitle(tx).title}</>;

export const TxIcon = ({
  tx,
  size,
  fallback,
}: {
  tx: Transaction;
  size: number;
  fallback: ReactNode;
}) => {
  if (useRowTitle(tx).venmo) return <VenmoMark size={size} />;
  return fallback === null ? (
    <span style={{ width: size, flexShrink: 0 }} aria-hidden="true" />
  ) : (
    fallback
  );
};
