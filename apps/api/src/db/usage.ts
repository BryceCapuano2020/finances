export const bumpUsage = (
  db: D1Database,
  connectionId: string,
  bucket: string,
  rows: number,
  calls: number,
) =>
  db
    .prepare(
      `INSERT INTO mcp_usage (connection_id, bucket, rows, calls) VALUES (?, ?, ?, ?)
       ON CONFLICT (connection_id, bucket) DO UPDATE SET rows = rows + excluded.rows, calls = calls + excluded.calls
       RETURNING rows, calls`,
    )
    .bind(connectionId, bucket, rows, calls);
