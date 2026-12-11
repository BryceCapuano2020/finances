import { Bar, Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { budgetSections } from "../lib/budget.ts";
import { monthLabel, monthOf } from "../lib/dates.ts";
import { usd0 } from "../lib/format.ts";

export const Budget = () => {
  const { snapshot, today } = useData();
  const month = monthOf(today);
  const sections = budgetSections(
    month,
    snapshot.categories,
    snapshot.budget,
    snapshot.transactions,
  );
  return (
    <>
      <PageHead title={`Budget ${monthLabel(month)}`} />
      {sections.length === 0 ? <p className="muted">No budget for this month.</p> : null}
      {sections.map((s) => (
        <Card
          key={s.key}
          title={s.label}
          aside={
            <span className="num muted small">
              {usd0(s.spentCents)} of {usd0(s.plannedCents)}
            </span>
          }
          flush
        >
          <Scroll>
            <table className="t">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col" className="progress-col">
                    Progress
                  </th>
                  <th scope="col" className="r">
                    Budget
                  </th>
                  <th scope="col" className="r">
                    Rollover
                  </th>
                  <th scope="col" className="r">
                    Spent
                  </th>
                  <th scope="col" className="r">
                    Left
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.rows.map((r) => (
                  <tr key={r.category.id}>
                    <th scope="row">{r.category.name}</th>
                    <td>
                      <Bar pct={r.pct} tone={r.tone} />
                    </td>
                    <td className="num r">{usd0(r.plannedCents)}</td>
                    <td className="num r muted">{r.rolloverCents ? usd0(r.rolloverCents) : "-"}</td>
                    <td className="num r">{usd0(r.spentCents)}</td>
                    <td className={`num r ${r.availableCents < 0 ? "neg" : "pos"}`}>
                      {usd0(r.availableCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        </Card>
      ))}
    </>
  );
};
