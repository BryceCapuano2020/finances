import { useData } from "../data.tsx";
import { syncPill } from "../lib/syncPill.ts";
import { latestSyncAt } from "../lib/syncStatus.ts";

export const SyncPill = () => {
  const { syncs, nowMs } = useData();
  const { label, stale } = syncPill(latestSyncAt(syncs), nowMs);
  return (
    <a
      className={`sync-pill ${stale ? "stale" : ""}`}
      href="#/settings/connections"
      aria-label={`Last sync ${label}`}
    >
      <span className="sync-dot" aria-hidden="true" />
      {label}
    </a>
  );
};
