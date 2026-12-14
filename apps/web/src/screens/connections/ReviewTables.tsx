import { shortDate } from "../../lib/dates.ts";
import { formatDollars } from "../../lib/format.ts";
import { type BriefRow, type LikelyPair, rowName } from "../../lib/plaidReview.ts";

const dollars = (cents: number): string => formatDollars(Math.abs(cents));

export const LikelyTable = ({
  pairs,
  accepted,
  onToggle,
}: {
  pairs: LikelyPair[];
  accepted: ReadonlySet<string>;
  onToggle: (plaidId: string) => void;
}) =>
  pairs.length === 0 ? null : (
    <div className="px-sect">
      <h3>Likely matches</h3>
      <div className="px-tbl">
        <table>
          <thead>
            <tr>
              <th>Accept</th>
              <th>Date</th>
              <th>Merchant</th>
              <th className="r">Ledger</th>
              <th className="r">Bank</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map((p) => (
              <tr key={p.plaid_id}>
                <td>
                  <input
                    type="checkbox"
                    checked={accepted.has(p.plaid_id)}
                    aria-label={`Accept ${rowName(p.plaid) || p.plaid_id}`}
                    onChange={() => onToggle(p.plaid_id)}
                  />
                </td>
                <td>{p.plaid ? shortDate(p.plaid.date) : ""}</td>
                <td>{rowName(p.plaid)}</td>
                <td className="r">{p.ledger ? dollars(p.ledger.amountCents) : ""}</td>
                <td className="r">{p.plaid ? dollars(p.plaid.amountCents) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

export const UnmatchedTable = ({ title, rows }: { title: string; rows: BriefRow[] | undefined }) =>
  !rows || rows.length === 0 ? null : (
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
            {rows.map((r) => (
              <tr key={`${r.date}:${rowName(r)}:${r.amountCents}`}>
                <td>{shortDate(r.date)}</td>
                <td>{rowName(r)}</td>
                <td className="r">{dollars(r.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
