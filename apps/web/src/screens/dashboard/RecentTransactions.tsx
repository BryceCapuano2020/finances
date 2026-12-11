import { formatCents } from "@finances/core";
import { Card, Scroll } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { shortDate } from "../../lib/dates.ts";
import { reviewCount } from "../../lib/groupByDay.ts";
import { rowTone } from "../../lib/tone.ts";

const ROWS = 8;

export const RecentTransactions = () => {
  const { snapshot } = useData();
  const { transactions, categories, accounts } = snapshot;
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  return (
    <Card
      title="Transactions"
      aside={
        <>
          <span className="muted small">{reviewCount(transactions)} need review</span>
          <a href="#/transactions">All</a>
        </>
      }
      flush
    >
      <Scroll>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Merchant</th>
              <th scope="col">Category</th>
              <th scope="col">Account</th>
              <th scope="col" className="r">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {transactions.slice(0, ROWS).map((t) => {
              const c = t.categoryId ? categoryById.get(t.categoryId) : undefined;
              return (
                <tr key={t.id}>
                  <td className="num muted">{shortDate(t.date)}</td>
                  <th scope="row">
                    {t.merchant}
                    {!t.reviewed ? <span className="new">NEW</span> : null}
                  </th>
                  <td className={c ? "" : "caution"}>{c?.name ?? "Uncategorized"}</td>
                  <td className="label">{accountName.get(t.accountId)}</td>
                  <td className={`num r ${rowTone(c)}`}>{formatCents(t.amountCents)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Scroll>
    </Card>
  );
};
