import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Scope } from "../contract.ts";
import { READ, WRITE } from "../scopes.ts";
import { type Connection, connectionsStore, IDLE_EXPIRY_MS } from "./connections-store.ts";

const DEFAULT_DAILY_ROW_CAP = 5000;

interface GrantEnv {
  DB: D1Database;
  OAUTH_PROVIDER: OAuthHelpers;
}

interface Approval {
  request: AuthRequest;
  clientName: string;
  userId: string;
  write: boolean;
  now: Date;
  newId?: () => string;
}

const grantedScopes = (requested: readonly string[], write: boolean): Scope[] =>
  write && requested.includes(WRITE) ? [READ, WRITE] : [READ];

export const approve = async (env: GrantEnv, a: Approval) => {
  const id = (a.newId ?? (() => crypto.randomUUID()))();
  const scopes = grantedScopes(a.request.scope, a.write);
  const userId = encodeURIComponent(a.userId);
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: a.request,
    userId,
    metadata: { connectionId: id, clientName: a.clientName },
    scope: scopes,
    props: { connectionId: id, household: "self" },
    revokeExistingGrants: false,
  });
  await connectionsStore(env.DB).insert({
    id,
    clientId: a.request.clientId,
    clientName: a.clientName,
    userId,
    scopes,
    accountIds: "all",
    dailyRowCap: DEFAULT_DAILY_ROW_CAP,
    createdAt: a.now.toISOString(),
  });
  return { id, redirectTo };
};

const grantIdOf = async (helpers: OAuthHelpers, c: Connection) => {
  let cursor: string | undefined;
  do {
    const page = await helpers.listUserGrants(c.userId, cursor ? { cursor } : {});
    const grant = page.items.find((g) => g.metadata?.connectionId === c.id);
    if (grant) return grant.id;
    cursor = page.cursor;
  } while (cursor);
  return null;
};

export const revokeConnection = async (env: GrantEnv, c: Connection, now: Date) => {
  const grantId = await grantIdOf(env.OAUTH_PROVIDER, c);
  if (grantId) await env.OAUTH_PROVIDER.revokeGrant(grantId, c.userId);
  await connectionsStore(env.DB).revoke(c.id, now.toISOString());
};

export const liveConnection = async (env: GrantEnv, id: string | undefined, now: Date) => {
  const store = connectionsStore(env.DB);
  const c = id ? await store.byId(id) : null;
  if (!c || c.revokedAt) return null;
  if (now.getTime() - Date.parse(c.lastUsedAt) > IDLE_EXPIRY_MS) {
    await revokeConnection(env, c, now);
    return null;
  }
  await store.touch(c.id, now.toISOString());
  return c;
};
