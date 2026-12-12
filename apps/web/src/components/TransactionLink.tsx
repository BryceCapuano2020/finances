import type { ReactNode } from "react";
import { transactionHref } from "../lib/hashRoute.ts";

export const TransactionLink = ({ id, children }: { id: string; children: ReactNode }) => (
  <a className="tx-link" href={transactionHref(id)}>
    {children}
  </a>
);
