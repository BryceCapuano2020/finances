import type { BillRowView, IsoMonth } from "@finances/core";
import type { ReactNode } from "react";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { shortDate } from "../../lib/dates.ts";
import { BillStatus } from "./BillStatus.tsx";

export const MarkedBillRow = ({
  bill,
  group,
  month,
  amount,
}: {
  bill: BillRowView;
  group: string;
  month: IsoMonth;
  amount: ReactNode;
}) => (
  <tr className="plan-row plan-bill" data-marked-bill={bill.id}>
    <th scope="row" className="plan-name">
      <span className="plan-icon">
        <CategoryIcon name={bill.name} group={group} size={15} />
      </span>
      <BillLink className="plan-link" id={bill.id} month={month}>
        {bill.name}
      </BillLink>
    </th>
    <td />
    <td className="num r muted">{shortDate(bill.dueDate)}</td>
    <td className="num r" data-label="Amount">
      {amount}
    </td>
    <td className="r">
      <BillStatus bill={bill} />
    </td>
    <td className="r" />
  </tr>
);
