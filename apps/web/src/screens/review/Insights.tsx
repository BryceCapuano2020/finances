import { insightRow } from "@finances/views/review/queue";
import { X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useToast } from "../../components/Toast.tsx";
import { useData } from "../../data.tsx";
import { shownFormat } from "../../lib/format.ts";
import { undoBatch } from "../../lib/undoBatch.ts";

// Keys dismissed but not yet committed. Lives outside the component so a remount
// within the Undo window keeps them hidden.
let dismissing: readonly string[] = [];
const listeners = new Set<() => void>();
const setDismissing = (next: readonly string[]) => {
  dismissing = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const getDismissing = () => dismissing;

// One batch for the whole screen, so dismissals inside the toast window share one Undo.
const dismissals = undoBatch((labels) =>
  labels.length === 1 ? `Dismissed ${labels[0]}` : `Dismissed ${labels.length} insights`,
);

export const Insights = () => {
  const { insights, dismissInsight } = useData();
  const toast = useToast();
  const hidden = useSyncExternalStore(subscribe, getDismissing);
  const shown = insights.filter((i) => !hidden.includes(i.key));
  if (shown.length === 0) return null;

  const dismiss = (key: string, label: string) => {
    const release = () => setDismissing(dismissing.filter((k) => k !== key));
    dismissals(toast, {
      label,
      hide: () => setDismissing([...dismissing, key]),
      commit: () => void dismissInsight(key).finally(release),
      restore: release,
    });
  };

  return (
    <section className="rv-insights" aria-label="Insights">
      <h2>Insights</h2>
      <ul>
        {shown
          .map((i) => insightRow(shownFormat(), i))
          .map((i) => (
            <li key={i.key}>
              <a className="rv-insight" href={`#${i.link}`}>
                <span className="rv-insight-label">{i.label}</span>
                <span className="rv-insight-figs">
                  {i.figures.map((f) => (
                    <span key={f.label} className="num">
                      <span className="muted">{f.label}</span> {f.value}
                    </span>
                  ))}
                </span>
              </a>
              <button
                type="button"
                className="btn ghost rv-dismiss"
                aria-label={`Dismiss ${i.label}`}
                onClick={() => dismiss(i.key, i.label)}
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
};
