import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { dateInputLabel } from "../lib/dates.ts";
import { lastImportDate } from "../lib/importDate.ts";
import { PlaidItems } from "./connections/PlaidItems.tsx";
import { SourceRow } from "./connections/SourceRow.tsx";

const SOURCES = [
  { name: "monarch", label: "Monarch" },
  { name: "snaptrade", label: "SnapTrade", connect: { href: "/auth/snaptrade/start" } },
] as const;

export const Connections = () => {
  const { syncs, nowMs, snapshot, demo } = useData();
  return (
    <>
      <PageHead title="Connections" />
      <PlaidItems />
      <Card title="Sources" flush>
        {SOURCES.map((s) => {
          const sync = syncs[s.name];
          const accounts = snapshot.accounts.filter((a) => a.source === s.name);
          if (!sync && accounts.length === 0 && !("connect" in s)) return null;
          const date =
            lastImportDate(snapshot, s.name) ??
            (s.name === "monarch" ? (sync?.finishedAt.slice(0, 10) ?? null) : null);
          return (
            <SourceRow
              key={s.name}
              name={s.name}
              label={s.label}
              sync={sync}
              accounts={accounts}
              imported={date ? dateInputLabel(date) : null}
              nowMs={nowMs}
              demo={demo}
              {...("connect" in s ? { connect: s.connect } : {})}
            />
          );
        })}
      </Card>
    </>
  );
};
