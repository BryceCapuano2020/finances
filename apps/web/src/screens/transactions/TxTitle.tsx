import type { ReactNode } from "react";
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
  return (tx) => rowTitle(tx, allAccounts.find((a) => a.id === tx.accountId)?.institution).title;
};

export const TxTitle = ({
  tx,
  heading = false,
  className = "",
}: {
  tx: Transaction;
  heading?: boolean;
  className?: string;
}) => {
  const { title, memo, venmo } = useRowTitle(tx);
  const Name = heading ? "h2" : "span";
  return (
    <span className={`merchant-stack ${className}`}>
      <Name className="merchant-name">{title}</Name>
      {venmo ? (
        <span className="merchant-memo muted small">
          {memo ? <span>{memo}</span> : null}
          <span className="venmo-source">
            <VenmoMark size={12} />
            Venmo
          </span>
        </span>
      ) : memo ? (
        <span className="merchant-memo muted small">{memo}</span>
      ) : null}
    </span>
  );
};

export const TxName = ({ tx }: { tx: Transaction }) => <>{useRowTitle(tx).title}</>;

export const TxIcon = ({
  tx,
  size,
  fallback,
}: {
  tx: Transaction;
  size: number;
  fallback: ReactNode;
}) => (useRowTitle(tx).venmo ? <VenmoMark size={size} /> : fallback);
