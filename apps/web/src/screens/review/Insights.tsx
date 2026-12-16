import { X } from "lucide-react";
import { useState } from "react";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { delayedCommit } from "../../lib/delayedCommit.ts";
import { formatDollars } from "../../lib/format.ts";

export const Insights = () => {
  const { insights, dismissInsight } = useData();
  const toast = useToast();
  const [hidden, setHidden] = useState<string[]>([]);
  const shown = insights.filter((i) => !hidden.includes(i.key));
  if (shown.length === 0) return null;

  const dismiss = (key: string, label: string) => {
    setHidden((keys) => [...keys, key]);
    const pending = delayedCommit(() => dismissInsight(key));
    toast.show(`Dismissed ${label}`, {
      label: "Undo",
      onExpire: pending.settle,
      run: () => {
        pending.cancel();
        setHidden((keys) => keys.filter((k) => k !== key));
      },
    });
  };

  return (
    <section className="rv-insights" aria-label="Insights">
      <h2>Insights</h2>
      <ul>
        {shown.map((i) => (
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
              onClick={() => dismiss(i.key, i.label ?? i.title)}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
