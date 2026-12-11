import { oauthStore } from "../../db/oauth-store.ts";
import type { SnapTradeClient, SnapTradeUser } from "./client.ts";

const SNAPTRADE_USER_ID = "owner";

export const loadUser = async (db: D1Database): Promise<SnapTradeUser | null> => {
  const record = await oauthStore(db, "snaptrade").read();
  return record ? (record.client as SnapTradeUser) : null;
};

export const ensureUser = async (
  db: D1Database,
  client: SnapTradeClient,
): Promise<SnapTradeUser> => {
  const existing = await loadUser(db);
  if (existing) return existing;
  const created = await client.call<SnapTradeUser>("POST", "/snapTrade/registerUser", null, {
    userId: SNAPTRADE_USER_ID,
  });
  const user = { userId: created.userId, userSecret: created.userSecret };
  await oauthStore(db, "snaptrade").write(
    { client: user, tokens: null, pkceVerifier: null, state: null },
    new Date().toISOString(),
  );
  return user;
};
