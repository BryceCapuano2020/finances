import type { BillRowView, IsoDate, IsoMonth } from "@finances/core";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { shortDate } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { BillStatus } from "./BillStatus.tsx";

export const MarkedBillRow = ({
  bill,
  group,
  month,
  today,
}: {
  bill: BillRowView;
  group: string;
  month: IsoMonth;
  today: IsoDate;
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
      <span className="plan-static">{formatDollars(bill.shownCents)}</span>
    </td>
    <td className="r">
      <BillStatus bill={bill} today={today} />
    </td>
    <td className="r" />
  </tr>
);
