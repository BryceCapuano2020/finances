export const SESSION_IDLE_MS = 30 * 60_000;

interface SessionRow {
  id: string;
}

export const resolveSession = async (
  db: D1Database,
  connectionId: string,
  mcpSessionId: string | null,
  now: Date,
  newId: () => string,
  write: boolean,
): Promise<string> => {
  const at = now.toISOString();
  const found = mcpSessionId
    ? await db
        .prepare("SELECT id FROM mcp_sessions WHERE connection_id = ? AND mcp_session_id = ?")
        .bind(connectionId, mcpSessionId)
        .first<SessionRow>()
    : await db
        .prepare(
          `SELECT id FROM mcp_sessions WHERE connection_id = ? AND mcp_session_id IS NULL
           AND last_write_at >= ? ORDER BY last_write_at DESC LIMIT 1`,
        )
        .bind(connectionId, new Date(now.getTime() - SESSION_IDLE_MS).toISOString())
        .first<SessionRow>();
  if (!write) return found?.id ?? newId();
  if (found) {
    await db
      .prepare("UPDATE mcp_sessions SET last_write_at = ? WHERE id = ?")
      .bind(at, found.id)
      .run();
    return found.id;
  }
  const id = newId();
  await db
    .prepare(
      "INSERT INTO mcp_sessions (id, connection_id, mcp_session_id, opened_at, last_write_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(id, connectionId, mcpSessionId, at, at)
    .run();
  return id;
};
