import { rowCapUse } from "@finances/core";
import { type Params, text, type View } from "../context.ts";
import {
  type AgentConnection,
  canWrite,
  capProblem,
  capText,
  connectedLabel,
  lastUsedLabel,
  parseCap,
} from "./agent-labels.ts";
import { demoConnections } from "./demo-agents.ts";
import { nowOf } from "./sync.ts";

export const AGENT_NOTES = [
  "Revoking ends access in 10 s unless you undo. Changes the agent made stay in Activity and can be undone.",
  "A cap counts rows changed since midnight. A call that would pass it is refused.",
  "Undoing a change does not count against the cap.",
  "A connection unused for 30 days expires.",
];

const listed = (params: Params): AgentConnection[] => {
  if (params.demo === true) return demoConnections();
  const body = text(params, "body");
  return body === null ? [] : (JSON.parse(body) as AgentConnection[]);
};

const row = (c: AgentConnection, nowMs: number) => {
  const use = rowCapUse(c.rows_today, c.daily_row_cap);
  return {
    id: c.id,
    name: c.client_name,
    write: canWrite(c),
    access: canWrite(c) ? "Read and write" : "Read",
    lastUsed: lastUsedLabel(c.last_used_at, nowMs),
    connected: connectedLabel(c.created_at),
    cap: capText(c.daily_row_cap),
    used: capText(c.rows_today),
    fraction: use.percent / 100,
    hot: use.hot,
    paused: c.daily_row_cap === 0,
  };
};

export const agents: View = ({ today }, params = {}) => {
  const caps = (params.caps ?? {}) as Record<string, number>;
  return {
    rows: listed(params).map((c) =>
      row({ ...c, daily_row_cap: caps[c.id] ?? c.daily_row_cap }, nowOf(params, today)),
    ),
    notes: AGENT_NOTES,
  };
};

export const agentCap: View = (_, params = {}) => {
  const typed = text(params, "text") ?? "";
  const cap = parseCap(typed);
  return { cap, problem: cap === null ? capProblem(typed) : null };
};
