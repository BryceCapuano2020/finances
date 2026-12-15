export type FetchPort = (input: string, init: RequestInit) => Promise<Response>;

export interface AnalyticsCredentials {
  accountId: string;
  token: string;
}

export type SqlRow = Record<string, unknown>;

export type SqlResult =
  | { ok: true; rows: SqlRow[] }
  | { ok: false; reason: "network" | "http" | "malformed"; message: string };

const endpoint = (accountId: string) =>
  `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/analytics_engine/sql`;

const isRows = (value: unknown): value is SqlRow[] =>
  Array.isArray(value) && value.every((row) => typeof row === "object" && row !== null);

export const analyticsSql = async (
  credentials: AnalyticsCredentials,
  sql: string,
  fetchPort: FetchPort,
): Promise<SqlResult> => {
  let response: Response;
  try {
    response = await fetchPort(endpoint(credentials.accountId), {
      method: "POST",
      headers: { authorization: `Bearer ${credentials.token}` },
      body: sql,
    });
  } catch {
    return { ok: false, reason: "network", message: "Analytics request failed." };
  }
  if (!response.ok)
    return { ok: false, reason: "http", message: `Analytics returned HTTP ${response.status}.` };
  const body: unknown = await response.json().catch(() => null);
  const data = (body as { data?: unknown } | null)?.data;
  return isRows(data)
    ? { ok: true, rows: data }
    : { ok: false, reason: "malformed", message: "Analytics returned an unexpected body." };
};
