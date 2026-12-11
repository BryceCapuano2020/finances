import { InsightItem } from "../components/Insight.tsx";
import { PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";

export const Insights = () => {
  const { insights, dismissInsight } = useData();
  return (
    <>
      <PageHead title="Insights" />
      <div className="card">
        {insights.map((i) => (
          <InsightItem key={i.key} insight={i} onDismiss={dismissInsight} />
        ))}
        {insights.length === 0 ? <p className="muted pad">Nothing to flag.</p> : null}
      </div>
    </>
  );
};
