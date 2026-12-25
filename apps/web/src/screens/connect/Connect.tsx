import { Bot, Check, ChevronDown, Eye, Pencil, Unplug, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, errorMessage, getJson, postJson } from "../../api.ts";
import { Button } from "../../components/Button.tsx";
import { Chip } from "../../components/Chip.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { type ConsentRequest, earlierSummary, endEarlierTitle } from "../../lib/connections.ts";
import "./connect.css";

const PRODUCT = "Ingot";

const notes = ({ read, write }: ConsentRequest["tool_counts"]) => [
  `Read covers ${read} tools: accounts, transactions, spending, cash flow, plans.`,
  `Write covers ${write} tools and appears as one change per call in Activity.`,
  "All accounts are shared, including future ones.",
  "The connection expires after 30 days unused. Revoke any time in Settings.",
];

type Load =
  | { state: "loading" }
  | { state: "gone" }
  | { state: "failed" }
  | { state: "ready"; request: ConsentRequest };

const useRequest = (id: string): Load => {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    document.title = `Connect an agent | ${PRODUCT}`;
    getJson<ConsentRequest>(`/api/connections/requests/${encodeURIComponent(id)}`).then(
      (request) => setLoad({ state: "ready", request }),
      (e) => setLoad({ state: e instanceof ApiError && e.status === 404 ? "gone" : "failed" }),
    );
  }, [id]);
  return load;
};

const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="cx-page">
    <div className="cx-top">
      <span className="cx-ico brand">
        <Wallet size={15} strokeWidth={1.75} aria-hidden="true" />
      </span>
      {PRODUCT}
    </div>
    <section className="cx-card">{children}</section>
  </div>
);

const Consent = ({ request }: { request: ConsentRequest }) => {
  const [write, setWrite] = useState(false);
  const [endEarlier, setEndEarlier] = useState(true);
  const { earlier } = request;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const decide = async (allow: boolean) => {
    setBusy(true);
    setError("");
    try {
      const { redirectTo } = await postJson<{ redirectTo: string }>(
        `/api/connections/requests/${encodeURIComponent(request.id)}`,
        {
          allow,
          write: allow && write,
          redirect_uri: request.redirect_uri,
          ...(allow && endEarlier && { end_earlier: earlier?.ids }),
        },
      );
      window.location.assign(redirectTo);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <div className="cx-who">
        <span className="cx-ico agent lg">
          <Bot size={26} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div>
          <div className="cx-label">Connect agent</div>
          <h1>{request.client_name}</h1>
        </div>
      </div>
      <div className="cx-field">
        <div className="cx-label">Return address</div>
        <div className="cx-value">{request.redirect_uri}</div>
      </div>
      <div className="cx-perm">
        <span className="cx-ico">
          <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="cx-body">
          <div className="cx-title">
            Read <Chip tone="pos">Always on</Chip>
          </div>
        </div>
      </div>
      <label className="cx-perm pick">
        <span className="cx-ico">
          <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="cx-body">
          <div className="cx-title">
            Write <Chip tone="accent">Optional</Chip>
          </div>
          <div className="cx-sub">
            Edit transactions, rules and budgets. Every change is logged and can be undone.
          </div>
        </div>
        <input
          className="cx-check"
          type="checkbox"
          aria-label="Allow write"
          checked={write}
          onChange={(e) => setWrite(e.target.checked)}
        />
        <span className="cx-tick">
          <Check size={14} strokeWidth={2.5} aria-hidden="true" />
        </span>
      </label>
      {earlier && (
        <label className="cx-perm pick">
          <span className="cx-ico">
            <Unplug size={15} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="cx-body">
            <div className="cx-title">{endEarlierTitle(earlier)}</div>
            <div className="cx-sub">{earlierSummary(earlier)}</div>
          </div>
          <input
            className="cx-check"
            type="checkbox"
            aria-label={endEarlierTitle(earlier)}
            checked={endEarlier}
            onChange={(e) => setEndEarlier(e.target.checked)}
          />
          <span className="cx-tick">
            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
          </span>
        </label>
      )}
      <details className="cx-det">
        <summary>
          Details <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
        </summary>
        <ul>
          {notes(request.tool_counts).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </details>
      <ErrorText message={error} />
      <div className="cx-actions">
        <Button disabled={busy} onClick={() => decide(false)}>
          Deny
        </Button>
        <Button variant="primary" disabled={busy} onClick={() => decide(true)}>
          Allow
        </Button>
      </div>
    </>
  );
};

export const Connect = ({ requestId }: { requestId: string }) => {
  const load = useRequest(requestId);
  return (
    <Shell>
      {load.state === "ready" ? <Consent request={load.request} /> : null}
      {load.state === "gone" ? <h1>Request expired</h1> : null}
      {load.state === "failed" ? <h1>Can't load</h1> : null}
    </Shell>
  );
};
