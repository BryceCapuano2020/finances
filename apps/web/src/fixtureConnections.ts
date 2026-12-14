import type { AgentConnection } from "./lib/connections.ts";

export const demoConnections = (): AgentConnection[] => [
  {
    id: "conn1",
    client_id: "agent1",
    client_name: "Claude",
    scopes: ["ledger:read", "ledger:write"],
    daily_row_cap: 5000,
    rows_today: 1240,
    created_at: "2030-12-02T10:00:00Z",
    last_used_at: "2030-12-10T07:58:00Z",
  },
  {
    id: "conn2",
    client_id: "agent2",
    client_name: "Atlas",
    scopes: ["ledger:read"],
    daily_row_cap: 5000,
    rows_today: 0,
    created_at: "2030-12-04T10:00:00Z",
    last_used_at: "2030-12-06T15:30:00Z",
  },
];
