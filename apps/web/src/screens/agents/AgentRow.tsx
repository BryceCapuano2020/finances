import { rowCapUse } from "@finances/core";
import { Bot, ExternalLink, Unplug } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { useData } from "../../data.tsx";
import {
  type AgentConnection,
  activityHref,
  canWrite,
  capProblem,
  capText,
  connectedLabel,
  lastUsedLabel,
  parseCap,
} from "../../lib/connections.ts";
import { useFocusReplacement } from "../../lib/useFocusReplacement.ts";

// The parent keys this by the saved cap, so a new cap starts a fresh draft without an effect that
// could overwrite what the user already typed.
const CapField = ({
  connection,
  disabled,
  onSave,
}: {
  connection: AgentConnection;
  disabled: boolean;
  onSave: (cap: number) => Promise<boolean>;
}) => {
  const cap = connection.daily_row_cap;
  const [draft, setDraft] = useState(capText(cap));
  const [problem, setProblem] = useState<string | null>(null);
  const commit = () => {
    const next = parseCap(draft);
    if (next === null) return setProblem(capProblem(draft));
    setProblem(null);
    if (next === cap) setDraft(capText(cap));
    else onSave(next).then((saved) => saved || setDraft(capText(cap)));
  };
  const use = rowCapUse(connection.rows_today, cap);
  return (
    <>
      <div className="ag-cap">
        <span className="ag-used">{capText(connection.rows_today)}</span>
        <span className="ag-label">of</span>
        <input
          value={draft}
          inputMode="numeric"
          disabled={disabled}
          aria-label={`Daily cap for ${connection.client_name}`}
          aria-invalid={problem ? true : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </div>
      <ErrorText message={problem ?? ""} />
      {cap === 0 && !problem && <div className="ag-label">Paused</div>}
      <div className={`ag-bar${use.hot ? " hot" : ""}`} role="presentation">
        <i style={{ width: `${use.percent}%` }} />
      </div>
    </>
  );
};

export const AgentRow = ({
  connection,
  revoked,
  onRevoke,
  onSaveCap,
}: {
  connection: AgentConnection;
  revoked: boolean;
  onRevoke: () => void;
  onSaveCap: (cap: number) => Promise<boolean>;
}) => {
  const { nowMs } = useData();
  const write = canWrite(connection);
  const chip = useFocusReplacement();
  return (
    <div className={`ag-row${revoked ? " revoked" : ""}`} data-connection={connection.id}>
      <div className="ag-who">
        <span className="ag-ico">
          <Bot size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div>
          <b>{connection.client_name}</b>
          <Chip tone={write ? "accent" : "neutral"}>{write ? "Read and write" : "Read"}</Chip>
        </div>
      </div>
      <div className="ag-cell">
        <div className="ag-label">Last used</div>
        <div>{lastUsedLabel(connection.last_used_at, nowMs)}</div>
      </div>
      <div className="ag-cell">
        <div className="ag-label">Connected</div>
        <div>{connectedLabel(connection.created_at)}</div>
      </div>
      <div className="ag-cell ag-capcell">
        <div className="ag-label">Rows changed today</div>
        {write ? (
          <CapField
            key={connection.daily_row_cap}
            connection={connection}
            disabled={revoked}
            onSave={onSaveCap}
          />
        ) : (
          <div>Read only</div>
        )}
      </div>
      <div className="ag-cell">
        <div className="ag-label">Changes</div>
        <a
          className="ag-link"
          href={activityHref(connection.id)}
          aria-label={`Activity, ${connection.client_name}`}
        >
          Activity <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>
      <div className="ag-acts">
        {revoked ? (
          <Chip focusRef={chip.ref(true)}>Revoked</Chip>
        ) : (
          <Button
            className="ag-revoke"
            aria-label={`Revoke, ${connection.client_name}`}
            onClick={() => {
              chip.arm(true);
              onRevoke();
            }}
          >
            <Unplug size={14} strokeWidth={1.75} aria-hidden="true" />
            Revoke
          </Button>
        )}
      </div>
    </div>
  );
};
