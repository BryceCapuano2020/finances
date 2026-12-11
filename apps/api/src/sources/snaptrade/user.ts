import type { SnapTradeClient, SnapTradeUser } from "./client.ts";

export const SNAPTRADE_USER_ID = "owner";

export const loadUser = async (db: D1Database): Promise<SnapTradeUser | null> => {
  const row = await db
    .prepare("SELECT client_json FROM oauth_tokens WHERE provider = 'snaptrade'")
    .first<{ client_json: string }>();
  return row ? (JSON.parse(row.client_json) as SnapTradeUser) : null;
};

export const ensureUser = async (
  db: D1Database,
  client: SnapTradeClient,
  now: () => string = () => new Date().toISOString(),
): Promise<SnapTradeUser> => {
  const existing = await loadUser(db);
  if (existing) return existing;
  const created = await client.call<SnapTradeUser>("POST", "/snapTrade/registerUser", null, {
    userId: SNAPTRADE_USER_ID,
  });
  const user = { userId: created.userId, userSecret: created.userSecret };
  await db
    .prepare(
      "INSERT INTO oauth_tokens (provider, client_json, updated_at) VALUES ('snaptrade', ?, ?) ON CONFLICT(provider) DO UPDATE SET client_json = excluded.client_json, updated_at = excluded.updated_at",
    )
    .bind(JSON.stringify(user), now())
    .run();
  return user;
};
