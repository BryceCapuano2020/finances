import { InsightItem } from "../../components/Insight.tsx";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";

const SHOWN = 3;

export const InsightsCard = () => {
  const { insights } = useData();
  return (
    <Card title="Insights" aside={<a href="#/insights">All {insights.length}</a>} flush>
      {insights.slice(0, SHOWN).map((i) => (
        <InsightItem key={i.key} insight={i} />
      ))}
      {insights.length === 0 ? <p className="muted pad">Nothing to flag.</p> : null}
    </Card>
  );
};
