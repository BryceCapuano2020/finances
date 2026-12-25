import type { ReactNode } from "react";
import { useTransactionHref } from "../hooks/useTransactionHref.ts";

export const TransactionLink = ({ id, children }: { id: string; children: ReactNode }) => {
  const href = useTransactionHref();
  return (
    <a className="tx-link" data-tx-open href={href(id)}>
      {children}
    </a>
  );
};
