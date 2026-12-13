import type { SyncResult } from "@finances/core";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Card } from "../../components/ui.tsx";
import { syncAge } from "../../lib/syncPill.ts";

const count = (n: number): string => `${n} ${n === 1 ? "account" : "accounts"}`;

export const SourceCard = ({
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
  accounts: number;
  imported: string | null;
  nowMs: number;
  connect?: { href: string };
  demo: boolean;
}) => {
  const [details, setDetails] = useState(false);
  const empty = !sync && accounts === 0;
  return (
    <Card
      title={label}
      aside={
        connect ? (
          demo ? (
            <Button variant="ghost" aria-disabled="true" title="Not in demo">
              {sync ? "Reconnect" : "Connect"}
            </Button>
          ) : (
            <a className="btn ghost" href={connect.href}>
              {sync ? "Reconnect" : "Connect"}
            </a>
          )
        ) : null
      }
    >
      <div className="row-between">
        {sync ? (
          sync.ok && sync.counts.accounts === 0 ? (
            <span className="muted">No accounts</span>
          ) : (
            <span className={sync.ok ? "pos" : "neg"}>{sync.ok ? "Healthy" : "Failed"}</span>
          )
        ) : (
          <span className="muted">{empty ? "None" : count(accounts)}</span>
        )}
        <span className="muted small">
          {sync ? syncAge(sync.finishedAt, nowMs) : imported ? `Imported ${imported}` : ""}
        </span>
      </div>
      {sync?.error ? (
        <>
          <Button variant="ghost" aria-expanded={details} onClick={() => setDetails(!details)}>
            Details
          </Button>
          {details ? <p className="neg small">{sync.error}</p> : null}
        </>
      ) : null}
    </Card>
  );
};
