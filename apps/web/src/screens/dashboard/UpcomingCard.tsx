import { formatCents, formatDollars } from "@finances/core";
import { Card } from "../../components/ui.tsx";
import { useData } from "../../data.tsx";
import { inDaysLabel } from "../../lib/dates.ts";
import { dueTotal, upcoming } from "../../lib/recurring.ts";

const WINDOW_DAYS = 30;

export const UpcomingCard = () => {
  const { snapshot, today } = useData();
  const due = upcoming(snapshot.recurring, today, WINDOW_DAYS, snapshot.categories).filter(
    (u) => !u.income,
  );
  return (
    <Card
      title="Upcoming"
      aside={<span className="num muted small">{formatDollars(dueTotal(due))} due</span>}
    >
      {due.map((u) => (
        <div className="row-between line" key={u.stream.id}>
          <span>{u.stream.merchant}</span>
          <span className="muted grow-left">{inDaysLabel(u.date, today)}</span>
          <span className="num">{formatCents(Math.abs(u.stream.amountCents))}</span>
        </div>
      ))}
      {due.length === 0 ? <p className="muted">Nothing due in {WINDOW_DAYS} days.</p> : null}
    </Card>
  );
};
