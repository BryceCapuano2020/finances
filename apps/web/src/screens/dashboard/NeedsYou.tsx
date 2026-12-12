import { useData } from "../../data.tsx";
import { reviewCount } from "../../lib/groupByDay.ts";
import { needsYou } from "../../lib/needsYou.ts";
import { upcoming } from "../../lib/recurring.ts";

const BILL_DAYS = 7;

export const NeedsYou = () => {
  const { snapshot, plaidItems, today } = useData();
  const items = needsYou({
    unreviewed: reviewCount(snapshot.transactions),
    brokenBanks: plaidItems.filter((i) => i.error).map((i) => i.institutionName),
    dueSoon: upcoming(snapshot.recurring, today, BILL_DAYS, snapshot.categories).filter(
      (u) => !u.income,
    ),
  });
  if (items.length === 0) return null;
  return (
    <section className="needs" aria-label="Needs you">
      <h2>Needs you</h2>
      <ul>
        {items.map((i) => (
          <li key={i.key}>
            <a href={i.href}>
              {i.dot ? <i className="dot act" aria-hidden="true" /> : null}
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
};
