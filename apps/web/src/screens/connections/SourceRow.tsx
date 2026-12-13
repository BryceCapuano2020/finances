import type { SyncResult } from "@finances/core";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { fedLabel } from "../../lib/plaid.ts";
import { syncAge } from "../../lib/syncPill.ts";
import { sourceStatus } from "../../lib/syncStatus.ts";
import { ConnRow } from "./ConnRow.tsx";

const ageOf = (
  name: string,
  sync: SyncResult | null | undefined,
  imported: string | null,
  nowMs: number,
): string => {
  if (name === "monarch") return imported ?? "";
  if (sync) return syncAge(sync.finishedAt, nowMs);
  return imported ? `Imported ${imported}` : "";
};

export const SourceRow = ({
  name,
  label,
  sync,
  accounts,
  imported,
  nowMs,
  connect,
  demo,
}: {
  name: string;
  label: string;
  sync: SyncResult | null | undefined;
  accounts: { name: string; closedOn?: string | undefined }[];
  imported: string | null;
  nowMs: number;
  connect?: { href: string };
  demo: boolean;
}) => {
  const [details, setDetails] = useState(false);
  const fed = fedLabel(accounts);
  const closedOnly = accounts.length > 0 && accounts.every((a) => a.closedOn);
  const needsAction = sync ? !sync.ok : true;
  const verb = sync ? "Reconnect" : "Connect";
  const action =
    connect && needsAction ? (
      demo ? (
        <Button variant="ghost" aria-disabled="true" title="Not in demo">
          {verb}
        </Button>
      ) : (
        <a className="btn ghost" href={connect.href}>
          {verb}
        </a>
      )
    ) : null;
  return (
    <ConnRow
      name={label}
      fed={fed}
      status={sourceStatus(name, sync, accounts.length, closedOnly)}
      age={ageOf(name, sync, imported, nowMs)}
      actions={
        <>
          {sync?.error ? (
            <Button variant="ghost" aria-expanded={details} onClick={() => setDetails(!details)}>
              Details
            </Button>
          ) : null}
          {action}
        </>
      }
      detail={details && sync?.error ? <p className="neg small conn-detail">{sync.error}</p> : null}
    />
  );
};
