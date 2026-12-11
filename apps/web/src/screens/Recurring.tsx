import { addMonths, formatCents, formatDollars, monthOf } from "@finances/core";
import { useState } from "react";
import { Card, PageHead, Scroll, Segmented } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { inDaysLabel, monthLabel, shortDate } from "../lib/dates.ts";
import { dueTotal, monthGrid, upcoming } from "../lib/recurring.ts";

const VIEWS = ["List", "Calendar"] as const;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const Recurring = () => {
  const { snapshot, today } = useData();
  const [view, setView] = useState<(typeof VIEWS)[number]>("List");
  const [month, setMonth] = useState(monthOf(today));
  const due = upcoming(snapshot.recurring, today, 60, snapshot.categories);
  return (
    <>
      <PageHead title="Recurring">
        <Segmented label="View" options={VIEWS} value={view} onChange={setView} />
      </PageHead>
      {view === "List" ? (
        <Card
          title="Upcoming"
          aside={<span className="num muted small">{formatDollars(dueTotal(due))} due</span>}
          flush
        >
          <Scroll>
            <table className="t">
              <thead>
                <tr>
                  <th scope="col">Merchant</th>
                  <th scope="col">Date</th>
                  <th scope="col">When</th>
                  <th scope="col">Cadence</th>
                  <th scope="col" className="r">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {due.map((u) => (
                  <tr key={u.stream.id}>
                    <th scope="row">{u.stream.merchant}</th>
                    <td className="num muted">{shortDate(u.date)}</td>
                    <td>{inDaysLabel(u.date, today)}</td>
                    <td className="muted">{u.stream.cadence}</td>
                    <td className="num r">{formatCents(Math.abs(u.stream.amountCents))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        </Card>
      ) : (
        <Card
          title={monthLabel(month)}
          aside={
            <>
              <button
                type="button"
                className="btn ghost"
                aria-label="Previous month"
                onClick={() => setMonth(addMonths(month, -1))}
              >
                Prev
              </button>
              <button
                type="button"
                className="btn ghost"
                aria-label="Next month"
                onClick={() => setMonth(addMonths(month, 1))}
              >
                Next
              </button>
            </>
          }
          flush
        >
          <Scroll>
            <table className="cal" aria-label={monthLabel(month)}>
              <thead>
                <tr>
                  {DAYS.map((d) => (
                    <th key={d} scope="col">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthGrid(month, snapshot.recurring).map((week) => (
                  <tr key={week[0]?.date}>
                    {week.map((c) => (
                      <td
                        key={c.date}
                        className={`cal-cell ${c.inMonth ? "" : "out"} ${c.date === today ? "today" : ""}`}
                      >
                        <span className="num muted small">{Number(c.date.slice(8))}</span>
                        {c.items.map((s) => (
                          <div key={s.id} className="cal-item">
                            {s.merchant}{" "}
                            <span className="num">{formatDollars(Math.abs(s.amountCents))}</span>
                          </div>
                        ))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        </Card>
      )}
    </>
  );
};
