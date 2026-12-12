import { formatCents } from "@finances/core";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { recentByDate } from "../../lib/recent.ts";
import { rowTone } from "../../lib/tone.ts";
import { MerchantLogo } from "../transactions/MerchantLogo.tsx";

const ROWS = 5;

export const RecentTransactions = () => {
  const { snapshot } = useData();
  const { transactions, categories, accounts } = snapshot;
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  return (
    <Card title="Transactions" aside={<a href="#/transactions">All</a>}>
      <ul className="recent">
        {recentByDate(transactions, ROWS).map((t) => {
          const c = t.categoryId ? categoryById.get(t.categoryId) : undefined;
          return (
            <li key={t.id} data-date={t.date}>
              <MerchantLogo name={t.merchant} url={t.logoUrl} category={c} />
              <div className="grow">
                <div className="recent-merchant">{t.merchant}</div>
                <div className="muted small">
                  {c?.name ?? "Uncategorized"}, {accountName.get(t.accountId)}
                </div>
              </div>
              <span className={`num ${rowTone(c)}`}>{formatCents(t.amountCents)}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};
