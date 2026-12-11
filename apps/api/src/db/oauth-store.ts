export interface OAuthRecord {
  client: unknown;
  tokens: unknown;
  pkceVerifier: string | null;
  state: string | null;
}

interface Row {
  client_json: string;
  tokens_json: string | null;
  pkce_verifier: string | null;
  state: string | null;
}

export const oauthStore = (db: D1Database, provider: string) => ({
  async read(): Promise<OAuthRecord | null> {
    const row = await db
      .prepare(
        "SELECT client_json, tokens_json, pkce_verifier, state FROM oauth_tokens WHERE provider = ?",
      )
      .bind(provider)
      .first<Row>();
    if (!row) return null;
    return {
      client: JSON.parse(row.client_json),
      tokens: row.tokens_json ? JSON.parse(row.tokens_json) : null,
      pkceVerifier: row.pkce_verifier,
      state: row.state,
    };
  },
  async write(record: OAuthRecord, now: string): Promise<void> {
    await db
      .prepare(
        `INSERT INTO oauth_tokens (provider, client_json, tokens_json, pkce_verifier, state, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET client_json = excluded.client_json,
           tokens_json = excluded.tokens_json, pkce_verifier = excluded.pkce_verifier,
           state = excluded.state, updated_at = excluded.updated_at`,
      )
      .bind(
        provider,
        JSON.stringify(record.client),
        record.tokens === null ? null : JSON.stringify(record.tokens),
        record.pkceVerifier,
        record.state,
        now,
      )
      .run();
  },
});
