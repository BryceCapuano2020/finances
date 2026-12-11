import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { agoLabel } from "../lib/dates.ts";

const SOURCES = [
  { name: "monarch", label: "Monarch", href: "/auth/monarch/start" },
  { name: "snaptrade", label: "SnapTrade", href: "/auth/snaptrade/start" },
] as const;

export const Connections = () => {
  const { syncs, nowMs } = useData();
  return (
    <>
      <PageHead title="Connections" />
      {SOURCES.map((s) => {
        const sync = syncs.find((x) => x.source === s.name);
        return (
          <Card
            key={s.name}
            title={s.label}
            aside={
              <a className="btn ghost" href={s.href}>
                {sync ? "Reconnect" : "Connect"}
              </a>
            }
          >
            {sync ? (
              <>
                <div className="row-between">
                  <span className={sync.ok ? "pos" : "neg"}>{sync.ok ? "Healthy" : "Failed"}</span>
                  <span className="muted small">Synced {agoLabel(sync.finishedAt, nowMs)}</span>
                </div>
                {sync.error ? <p className="neg small">{sync.error}</p> : null}
                <div className="figures">
                  {Object.entries(sync.counts).map(([k, v]) => (
                    <div key={k}>
                      <div className="label small">{k}</div>
                      <div className="num fig">{v}</div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="muted">Not connected.</p>
            )}
          </Card>
        );
      })}
    </>
  );
};
