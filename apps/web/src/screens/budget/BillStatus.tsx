import type { BillRowView } from "@finances/core";
import { Check, Clock } from "lucide-react";

export const BillStatus = ({ bill }: { bill: BillRowView | undefined }) =>
  !bill ? null : bill.status === "paid" ? (
    <span className="bill-paid pos">
      <Check size={16} strokeWidth={2} aria-hidden="true" />
      <span className="sr">Paid</span>
    </span>
  ) : bill.status === "late" ? (
    <span className="bill-late">
      <Clock size={14} strokeWidth={2} aria-hidden="true" />
      Late
    </span>
  ) : (
    <span className="bill-unpaid muted">Unpaid</span>
  );
