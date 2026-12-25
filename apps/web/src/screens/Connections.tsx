import { Plus } from "lucide-react";
import { Button } from "../components/Button.tsx";
import { RefreshButton } from "../components/RefreshButton.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { useData } from "../data.tsx";
import { usePlaidConnect } from "../hooks/usePlaidConnect.ts";
import { ADD_BANK } from "../lib/copy.ts";
import { dateInputLabel } from "../lib/dates.ts";
import { lastImportDate } from "../lib/importDate.ts";
import { DuplicatesEntry } from "./connections/DuplicatesEntry.tsx";
import { PlaidItems } from "./connections/PlaidItems.tsx";
import { SourceRow } from "./connections/SourceRow.tsx";

const SOURCES = [{ name: "monarch", label: "Monarch" }] as const;
const DEMO_HINT = "Not in demo";

export const Connections = () => {
  const { syncs, nowMs, snapshot, demo } = useData();
  const { error, detail, connect, busy } = usePlaidConnect();
  const unavailable = demo || busy;
  const sources = SOURCES.map((s) => ({
    ...s,
    sync: syncs[s.name],
    accounts: snapshot.accounts.filter((a) => a.source === s.name),
  })).filter((s) => s.sync || s.accounts.length > 0);
  return (
    <>
      <PageHead stable title="Connections">
        <RefreshButton variant="secondary" />
        <Button
          aria-disabled={unavailable}
          title={demo ? DEMO_HINT : undefined}
          onClick={() => !unavailable && connect("investments")}
        >
          Add investments
        </Button>
        <Button
          variant="primary"
          aria-disabled={unavailable}
          title={demo ? DEMO_HINT : undefined}
          data-connect
          onClick={() => !unavailable && connect("banking")}
        >
          <Plus size={14} aria-hidden="true" strokeWidth={2} />
          {ADD_BANK}
        </Button>
      </PageHead>
      <DuplicatesEntry />
      <PlaidItems connect={connect} error={error} detail={detail} busy={busy} />
      {sources.length > 0 ? (
        <Card title="Sources" flush>
          {sources.map(({ name, label, sync, accounts }) => {
            const date =
              lastImportDate(snapshot, name) ??
              (name === "monarch" ? (sync?.finishedAt.slice(0, 10) ?? null) : null);
            return (
              <SourceRow
                key={name}
                name={name}
                label={label}
                sync={sync}
                accounts={accounts}
                imported={date ? dateInputLabel(date) : null}
                nowMs={nowMs}
                demo={demo}
              />
            );
          })}
        </Card>
      ) : null}
    </>
  );
};
