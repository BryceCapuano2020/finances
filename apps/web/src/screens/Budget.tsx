import { budgetFor, formatDollars, monthOf, netTransactions } from "@finances/core";
import { putJson } from "../api.ts";
import { ErrorText } from "../components/ErrorText.tsx";
import { Bar, Card, PageHead, Scroll } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { useAction } from "../hooks/useAction.ts";
import { budgetSections } from "../lib/budget.ts";
import { monthLabel } from "../lib/dates.ts";
import { setPlanned } from "../lib/edits.ts";
import { PlannedCell } from "./budget/PlannedCell.tsx";

export const Budget = () => {
  const { snapshot, today, editSnapshot } = useData();
  const [error, run] = useAction();
  const month = monthOf(today);
  const sections = budgetSections(
    month,
    snapshot.categories,
    budgetFor(snapshot, month),
    netTransactions(snapshot),
  );
  return (
    <>
      <PageHead title={`Budget ${monthLabel(month)}`} />
      <ErrorText message={error} />
      {sections.length === 0 ? <p className="muted">No budget for this month.</p> : null}
      {sections.map((s) => (
        <Card
          key={s.key}
          title={s.label}
          aside={
            <span className="num muted small">
              {formatDollars(s.spentCents)} of {formatDollars(s.plannedCents)}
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
                    <td className="num r">
                      <PlannedCell
                        name={r.category.name}
                        cents={r.plannedCents}
                        onSave={(cents) =>
                          run(() =>
                            editSnapshot(
                              (s) => setPlanned(s, month, r.category.id, cents),
                              () =>
                                putJson(`/api/budget/${month}/${r.category.id}`, {
                                  plannedCents: cents,
                                }),
                            ),
                          )
                        }
                      />
                    </td>
                    <td className="num r muted">
                      {r.rolloverCents ? formatDollars(r.rolloverCents) : "-"}
                    </td>
                    <td className="num r">{formatDollars(r.spentCents)}</td>
                    <td className={`num r ${r.availableCents < 0 ? "neg" : "pos"}`}>
                      {formatDollars(r.availableCents)}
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
