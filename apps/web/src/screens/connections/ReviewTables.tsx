import { useData } from "../../data.tsx";
import {
  type BriefRow,
  type LikelyPair,
  likelyDate,
  newestFirst,
  rowAmount,
  rowDate,
  rowName,
} from "../../lib/plaidReview.ts";

const Amount = ({ cents }: { cents: number }) => (
  <span className={`num ${cents > 0 ? "pos" : ""}`}>{rowAmount(cents)}</span>
);

const Side = ({ row }: { row: BriefRow | null }) =>
  row ? (
    <>
      <div>{rowName(row)}</div>
      <Amount cents={row.amountCents} />
    </>
  ) : null;

export const LikelyTable = ({
  pairs,
  accepted,
  onToggle,
}: {
  pairs: LikelyPair[];
  accepted: ReadonlySet<string>;
  onToggle: (plaidId: string) => void;
}) => {
  const { today } = useData();
  return pairs.length === 0 ? null : (
    <div className="px-sect">
      <h3>Likely matches</h3>
      <div className="px-tbl">
        <table>
          <thead>
            <tr>
              <th>Accept</th>
              <th>Date</th>
              <th>Ledger</th>
              <th>Bank</th>
            </tr>
          </thead>
          <tbody>
            {newestFirst(pairs, likelyDate).map((p) => (
              <tr key={p.plaid_id}>
                <td>
                  <input
                    type="checkbox"
                    checked={accepted.has(p.plaid_id)}
                    aria-label={`Accept ${rowName(p.ledger) || rowName(p.bank) || p.plaid_id}`}
                    onChange={() => onToggle(p.plaid_id)}
                  />
                </td>
                <td className="d">{rowDate(likelyDate(p), today)}</td>
                <td>
                  <Side row={p.ledger} />
                </td>
                <td>
                  <Side row={p.bank} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const UnmatchedTable = ({ title, rows }: { title: string; rows: BriefRow[] }) => {
  const { today } = useData();
  return rows.length === 0 ? null : (
    <div className="px-sect">
      <h3>{title}</h3>
      <div className="px-tbl">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Merchant</th>
              <th className="r">Amount</th>
            </tr>
          </thead>
          <tbody>
            {newestFirst(rows, (r) => r.date).map((r) => (
              <tr key={r.id}>
                <td className="d">{rowDate(r.date, today)}</td>
                <td>{rowName(r)}</td>
                <td className="r">
                  <Amount cents={r.amountCents} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
