import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { agoLabel, dateInputLabel } from "../lib/dates.ts";
import { lastImportDate } from "../lib/importDate.ts";
import { PlaidItems } from "./connections/PlaidItems.tsx";

const SOURCES = [
  { name: "plaid", label: "Plaid" },
  { name: "monarch", label: "Monarch" },
  { name: "snaptrade", label: "SnapTrade", href: "/auth/snaptrade/start" },
] as const;

const importLabel = (date: string | null): string =>
  date ? `Imported ${dateInputLabel(date)}` : "No transactions";

export const Connections = () => {
  const { syncs, nowMs, snapshot } = useData();
  return (
    <>
      <PageHead title="Connections" />
      <PlaidItems />
      {SOURCES.map((s) => {
        const sync = syncs[s.name];
        const hasAccounts = snapshot.accounts.some((a) => a.source === s.name);
        if (sync === undefined && !hasAccounts) return null;
        return (
          <Card
            key={s.name}
            title={s.label}
            aside={
              "href" in s ? (
                <a className="btn ghost" href={s.href}>
                  {sync ? "Reconnect" : "Connect"}
                </a>
              ) : null
            }
          >
            {sync ? (
              <>
                <div className="row-between">
                  {sync.ok && sync.counts.accounts === 0 ? (
                    <span className="muted">No accounts</span>
                  ) : (
                    <span className={sync.ok ? "pos" : "neg"}>
                      {sync.ok ? "Healthy" : "Failed"}
                    </span>
                  )}
                  <span className="muted small">Synced {agoLabel(sync.finishedAt, nowMs)}</span>
                </div>
                {sync.error ? <p className="neg small">{sync.error}</p> : null}
              </>
            ) : hasAccounts ? (
              <span className="muted small">{importLabel(lastImportDate(snapshot, s.name))}</span>
            ) : (
              <p className="muted">Not connected.</p>
            )}
          </Card>
        );
      })}
    </>
  );
};
