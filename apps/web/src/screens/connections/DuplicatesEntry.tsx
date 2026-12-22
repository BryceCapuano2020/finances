import { Stat } from "../../components/ui.tsx";
import { useDuplicates } from "../../hooks/useDuplicates.ts";
import { formatNet } from "../../lib/format.ts";
import "./connections.css";

export const DuplicatesEntry = () => {
  const { view } = useDuplicates();
  if (!view || (view.count === 0 && view.tiedCount === 0)) return null;
  return (
    <section className="dup-entry" aria-label="Duplicates">
      <h2>Duplicates</h2>
      <Stat label="Charges" value={String(view.count || view.tiedCount)} />
      {view.count ? (
        <Stat label="Total" value={formatNet(-view.totalCents)} />
      ) : (
        <Stat label="Tied" value="" />
      )}
      <a className="btn" href="#/settings/connections/duplicates">
        Review<span className="sr"> duplicates</span>
      </a>
    </section>
  );
};
