import type { MiddlewareHandler } from "hono";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

export interface AccessConfig {
  verify: (token: string) => Promise<boolean>;
  machineToken: string;
}

export interface AccessVariables {
  machine: boolean;
}

const PUBLIC_ROUTES = new Set(["GET /health", "POST /webhooks/plaid"]);
const MACHINE_ROUTES = new Set(["POST /api/baseline/runs", "GET /api/llm/budget"]);

export const jwtVerifier =
  (keys: JWTVerifyGetKey, expected: { audience: string; issuer: string }) => (token: string) =>
    jwtVerify(token, keys, expected).then(
      () => true,
      () => false,
    );

const jwks = new Map<string, JWTVerifyGetKey>();
const jwksFor = (issuer: string) => {
  const known = jwks.get(issuer);
  if (known) return known;
  const keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  jwks.set(issuer, keys);
  return keys;
};

export const accessConfig = (env: {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  BASELINE_TOKEN?: string;
}): AccessConfig | null => {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.BASELINE_TOKEN) return null;
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  const keys = jwksFor(issuer);
  return {
    verify: jwtVerifier(keys, { audience: env.ACCESS_AUD, issuer }),
    machineToken: env.BASELINE_TOKEN,
  };
};

const sameSecret = async (a: string, b: string) => {
  const digest = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [x, y] = (await Promise.all([digest(a), digest(b)])).map((d) => new Uint8Array(d));
  return x !== undefined && y !== undefined && x.every((byte, i) => byte === y[i]);
};

export const accessGuard =
  <E extends object>(
    config: (env: E) => AccessConfig | null,
  ): MiddlewareHandler<{
    Bindings: E;
    Variables: AccessVariables;
  }> =>
  async (c, next) => {
    if (PUBLIC_ROUTES.has(`${c.req.method} ${c.req.path}`)) return next();
    const cfg = config(c.env);
    if (!cfg) return c.json({ error: "access not configured" }, 503);
    const bearer = c.req.header("authorization")?.replace(/^Bearer /, "");
    const machineRoute = MACHINE_ROUTES.has(`${c.req.method} ${c.req.path}`);
    if (machineRoute && bearer && (await sameSecret(bearer, cfg.machineToken))) {
      c.set("machine", true);
      return next();
    }
    const jwt = c.req.header("cf-access-jwt-assertion");
    if (jwt && (await cfg.verify(jwt))) return next();
    return c.json({ error: "unauthorized" }, 401);
  };
