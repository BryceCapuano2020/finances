import { useData } from "../data.tsx";
import { pillView } from "../lib/syncPill.ts";

export const SyncPill = () => {
  const { syncs, plaidItems, nowMs, snapshot, today } = useData();
  const { text, aria, alert } = pillView(syncs, plaidItems, nowMs, snapshot.accounts, today);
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
