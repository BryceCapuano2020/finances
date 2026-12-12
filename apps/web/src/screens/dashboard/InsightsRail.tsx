import { X } from "lucide-react";
import { useData } from "../../data.tsx";
import { insightRow } from "../../lib/insightRow.ts";

export const InsightsRail = () => {
  const { insights, dismissInsight, snapshot } = useData();
  if (insights.length === 0) return null;
  return (
    <section className="rail-block" aria-label="Insights">
      <h2>Insights</h2>
      <ul>
        {insights.map((i) => {
          const row = insightRow(i, snapshot.categories);
          return (
            <li key={i.key}>
              <div className="grow">
                <div className="label">{row.label}</div>
                <div className="num fig">{row.number}</div>
              </div>
              <button
                type="button"
                className="btn ghost"
                aria-label={`Dismiss ${row.label}`}
                onClick={() => dismissInsight(i.key)}
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
