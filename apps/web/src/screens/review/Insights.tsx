import { formatDollars } from "@finances/core";
import { X } from "lucide-react";
import { useData } from "../../data.tsx";

export const Insights = () => {
  const { insights, dismissInsight } = useData();
  if (insights.length === 0) return null;
  return (
    <section className="rv-insights" aria-label="Insights">
      <h2>Insights</h2>
      <ul>
        {insights.map((i) => (
          <li key={i.key}>
            <a className="rv-insight" href={i.link ? `#${i.link}` : "#/spending"}>
              <span className="rv-insight-label">{i.label ?? i.title}</span>
              <span className="rv-insight-figs">
                {i.figures.slice(0, 2).map((f) => (
                  <span key={f.label} className="num">
                    <span className="muted">{f.label}</span>{" "}
                    {f.cents !== undefined ? formatDollars(f.cents) : f.value}
                  </span>
                ))}
              </span>
            </a>
            <button
              type="button"
              className="btn ghost rv-dismiss"
              aria-label={`Dismiss ${i.label ?? i.title}`}
              onClick={() => dismissInsight(i.key)}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
