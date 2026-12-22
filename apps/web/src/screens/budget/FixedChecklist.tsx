import type { BillCard, BillCardRow, IsoMonth } from "@finances/core";
import { BillLink } from "../../components/BillLink.tsx";
import { CategoryIcon } from "../../components/CategoryIcon.tsx";
import { CategoryLink } from "../../components/CategoryLink.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { BillStatus } from "./BillStatus.tsx";
import { MarkedBillRow } from "./MarkedBillRow.tsx";
import { PlanCell } from "./PlanCell.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { Switch } from "./Switch.tsx";

export const FixedChecklist = ({
  card,
  month,
  readOnly,
  editing,
  off,
  onPlanned,
  onAmount,
  onTurnOff,
}: {
  card: BillCard;
  month: IsoMonth;
  readOnly: boolean;
  editing: boolean;
  off: string[];
  onPlanned: (categoryId: string, cents: number) => unknown;
  onAmount: (entryId: string, cents: number) => unknown;
  onTurnOff: (categoryId: string) => void;
}) => {
  const { snapshot } = useData();
  if (card.rows.length === 0) return null;
  const known = (id: string) => snapshot.categories.find((c) => c.id === id);
  const groupOf = (id: string) => known(id)?.group ?? "";
  const amountCell = ({ kind, bill, name, editCents, ...row }: BillCardRow) => {
    if (editCents === null)
      return <span className="plan-static num">{formatDollars(row.amountCents)}</span>;
    if (kind !== "bill" && editCents === 0 && row.spentCents !== 0)
      return (
        <>
          <span className="plan-static">{formatNet(row.spentCents)}</span>{" "}
          {readOnly ? null : (
            <PlanCell
              name={name}
              cents={editCents}
              onSave={(cents) => onPlanned(row.categoryId, cents)}
            />
          )}
        </>
      );
    const priced = bill && editCents > 0 ? bill.entry : null;
    return (
      <PlanCell
        name={kind === "rest" ? `${name} beyond bills` : name}
        cents={priced?.amountCents ?? editCents}
        shownCents={row.amountCents}
        readOnly={readOnly}
        onSave={(cents) =>
          priced && cents > 0 ? onAmount(priced.id, cents) : onPlanned(row.categoryId, cents)
        }
        onUndo={(saved) =>
          priced && saved > 0
            ? onAmount(priced.id, priced.amountCents)
            : onPlanned(row.categoryId, editCents)
        }
      />
    );
  };
  return (
    <Card
      title="Bills"
      aside={
        <span className="num muted small">
          {formatDollars(card.paidCents)} of {formatDollars(card.totalCents)} paid
        </span>
      }
      flush
    >
      <PlanTable label="Bills" heads={["Name", "Due", "Amount", "Status"]} editing={editing}>
        {card.rows.map((r) => {
          const { bill, categoryId: id, name } = r;
          if (bill?.marked)
            return <MarkedBillRow key={r.key} bill={bill} group={groupOf(id)} month={month} />;
          return (
            <tr key={r.key} className={`plan-row plan-bill ${off.includes(id) ? "off" : ""}`}>
              <th scope="row" className="plan-name">
                <span className="plan-icon">
                  <CategoryIcon name={name} group={groupOf(id)} size={15} />
                </span>
                {!known(id) && !bill ? (
                  name
                ) : bill ? (
                  <BillLink className="plan-link" id={id} month={month}>
                    {name}
                  </BillLink>
                ) : (
                  <CategoryLink className="plan-link" id={id} month={month}>
                    {name}
                  </CategoryLink>
                )}
              </th>
              <td />
              <td className="num r muted">{bill ? shortDate(bill.dueDate) : null}</td>
              <td className="num r" data-label="Amount">
                {amountCell(r)}
              </td>
              <td className="r">
                <BillStatus bill={bill} />
              </td>
              <td className="r">
                {editing && r.kind !== "rest" ? (
                  <Switch
                    label={`Include ${name}`}
                    checked={!off.includes(id)}
                    onChange={() => onTurnOff(id)}
                  />
                ) : null}
              </td>
            </tr>
          );
        })}
      </PlanTable>
    </Card>
  );
};
