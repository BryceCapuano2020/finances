import { formatDollars } from "@finances/core";
import { X } from "lucide-react";
import { useData } from "../../data.tsx";

export const InsightsRail = () => {
  const { insights, dismissInsight } = useData();
  if (insights.length === 0) return null;
  return (
    <section className="rail-block" aria-label="Insights">
      <h2>Insights</h2>
      <ul>
        {insights.map((i) => {
          const figure = i.figures[0];
          const number = figure?.cents !== undefined ? formatDollars(figure.cents) : figure?.value;
          return (
            <li key={i.key}>
              <div className="grow">
                <div className="label">{i.title}</div>
                {number ? <div className="num fig">{number}</div> : null}
              </div>
              <button
                type="button"
                className="btn ghost"
                aria-label={`Dismiss ${i.title}`}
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
