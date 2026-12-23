import { ChevronDown, Plug } from "lucide-react";
import { errorMessage } from "../api.ts";
import { Button } from "../components/Button.tsx";
import { useToast } from "../components/Toast.tsx";
import { PageHead } from "../components/ui.tsx";
import { useConnections } from "../hooks/useConnections.ts";
import { useStagedRemoval } from "../hooks/useStagedRemoval.ts";
import type { AgentConnection } from "../lib/connections.ts";
import { AgentRow } from "./agents/AgentRow.tsx";
import { ServerAddress } from "./agents/ServerAddress.tsx";
import "./agents/agents.css";

const NOTES = [
  "Revoking ends access in 10 s unless you undo. Changes the agent made stay in Activity and can be undone.",
  "A cap counts rows changed since midnight. A call that would pass it is refused.",
  "Undoing a change does not count against the cap.",
  "A connection unused for 30 days expires.",
];

export const Agents = () => {
  const { items, status, saveCap, revoke, retry } = useConnections();
  const toast = useToast();
  const removal = useStagedRemoval<AgentConnection>({
    keyOf: (c) => c.id,
    single: (c) => `Revoked ${c.client_name}`,
    commit: async (gone) => {
      if (!(await revoke(gone))) toast.refuse("Revoke failed");
    },
  });

  const save = async (connection: AgentConnection, cap: number): Promise<boolean> => {
    try {
      await saveCap(connection.id, cap);
      toast.show("Cap saved");
      return true;
    } catch (e) {
      toast.refuse(errorMessage(e));
      return false;
    }
  };

  return (
    <>
      <PageHead stable title="Agents" />
      <div className="ag-body">
        <details className="ag-details">
          <summary>
            Details <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
          </summary>
          <ul>
            {NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
        {status === "failed" ? (
          <div className="empty" role="alert">
            <h2>Can't load</h2>
            <Button variant="primary" onClick={retry}>
              Retry
            </Button>
          </div>
        ) : null}
        {status === "ready" && items.length === 0 ? (
          <div className="ag-empty">
            <span className="ag-ico lg">
              <Plug size={20} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2>No agents connected</h2>
            <ServerAddress />
          </div>
        ) : null}
        {status === "loading" ? <div className="list-hold" aria-hidden="true" /> : null}
        <div className="ag-list">
          {items.map((c) => (
            <AgentRow
              key={c.id}
              connection={c}
              revoked={removal.isStaged(c)}
              onRevoke={() => removal.stage(c)}
              onSaveCap={(cap) => save(c, cap)}
            />
          ))}
        </div>
      </div>
    </>
  );
};
