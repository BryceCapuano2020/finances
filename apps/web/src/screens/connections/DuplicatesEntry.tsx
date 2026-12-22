import { useDuplicates } from "../../hooks/useDuplicates.ts";
import { formatNet } from "../../lib/format.ts";
import "./duplicates.css";

export const DuplicatesEntry = () => {
  const { view } = useDuplicates();
  if (!view || (view.count === 0 && view.tiedCount === 0)) return null;
  return (
    <section className="dup-entry" aria-label="Duplicates">
      <h2>Duplicates</h2>
      <div className="tile">
        <div className="label">Charges</div>
        <div className="num value">{view.count || view.tiedCount}</div>
      </div>
      <div className="tile">
        {view.count ? (
          <>
            <div className="label">Total</div>
            <div className="num value">{formatNet(-view.totalCents)}</div>
          </>
        ) : (
          <div className="label">Tied</div>
        )}
      </div>
      <a className="btn" href="#/settings/connections/duplicates">
        Review<span className="sr"> duplicates</span>
      </a>
    </section>
  );
};
