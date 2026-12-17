import type { BillRowView, IsoDate } from "@finances/core";
import { Check, Clock } from "lucide-react";

export const BillStatus = ({ bill, today }: { bill: BillRowView | undefined; today: IsoDate }) =>
  !bill ? null : bill.paid ? (
    <span className="bill-paid pos">
      <Check size={16} strokeWidth={2} aria-hidden="true" />
      <span className="sr">Paid</span>
    </span>
  ) : bill.dueDate < today ? (
    <span className="bill-late">
      <Clock size={14} strokeWidth={2} aria-hidden="true" />
      Late
    </span>
  ) : null;
