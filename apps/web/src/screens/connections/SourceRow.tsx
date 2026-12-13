import type { SyncResult } from "@finances/core";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { fedLabel } from "../../lib/plaid.ts";
import { syncAge } from "../../lib/syncPill.ts";
import { ConnRow } from "./ConnRow.tsx";

type Status = { label: string; tone: string };

const statusOf = (
  sync: SyncResult | null | undefined,
  total: number,
  closedOnly: boolean,
): Status => {
  if (!sync) return { label: total === 0 ? "None" : "Imported", tone: "muted" };
  if (!sync.ok) return { label: "Failed", tone: "neg" };
  if (total === 0) return { label: "No accounts", tone: "muted" };
  if (closedOnly) return { label: "All closed", tone: "muted" };
  return { label: "Healthy", tone: "pos" };
};

export const SourceRow = ({
  label,
  sync,
  accounts,
  imported,
  nowMs,
  connect,
  demo,
}: {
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
      status={statusOf(sync, accounts.length, closedOnly)}
      age={sync ? syncAge(sync.finishedAt, nowMs) : imported ? `Imported ${imported}` : ""}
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
