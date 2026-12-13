import { useData } from "../data.tsx";
import { pillView } from "../lib/syncPill.ts";

export const SyncPill = () => {
  const { syncs, plaidItems, nowMs } = useData();
  const { text, aria, alert } = pillView(syncs, plaidItems, nowMs);
  return (
    <a
      className={`sync-pill ${alert ? "stale" : ""}`}
      href="#/settings/connections"
      aria-label={aria}
      title={aria}
    >
      <span className="sync-dot" aria-hidden="true" />
      {text}
    </a>
  );
};
