import { useData } from "../data.tsx";
import { syncPill } from "../lib/syncPill.ts";
import { latestSyncAt, latestSyncFailed } from "../lib/syncStatus.ts";

export const SyncPill = () => {
  const { syncs, nowMs } = useData();
  const { label, stale } = syncPill(latestSyncAt(syncs), nowMs);
  const failed = latestSyncFailed(syncs);
  return (
    <a
      className={`sync-pill ${stale || failed ? "stale" : ""}`}
      href="#/settings/connections"
      aria-label={failed ? `Last sync failed ${label} ago` : `Last sync ${label}`}
    >
      <span className="sync-dot" aria-hidden="true" />
      {failed ? "failed" : label}
    </a>
  );
};
