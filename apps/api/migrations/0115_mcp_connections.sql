CREATE TABLE mcp_connections (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  user_id TEXT NOT NULL,
  scopes TEXT NOT NULL,
  account_ids_json TEXT NOT NULL DEFAULT '"all"',
  daily_row_cap INTEGER NOT NULL DEFAULT 5000,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX mcp_connections_client ON mcp_connections (client_id);
CREATE TABLE mcp_auth_requests (
  id TEXT PRIMARY KEY,
  request_json TEXT NOT NULL,
  client_name TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE mcp_sessions (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  mcp_session_id TEXT,
  opened_at TEXT NOT NULL,
  last_write_at TEXT NOT NULL
);
CREATE INDEX mcp_sessions_connection ON mcp_sessions (connection_id, last_write_at);
CREATE TABLE mcp_usage (
  connection_id TEXT NOT NULL,
  bucket TEXT NOT NULL,
  rows INTEGER NOT NULL DEFAULT 0,
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (connection_id, bucket)
);
CREATE TABLE mcp_previews (
  handle TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  rows INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE mcp_idempotency (
  connection_id TEXT NOT NULL,
  key TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (connection_id, key)
);
