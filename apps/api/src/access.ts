import type { Context, MiddlewareHandler } from "hono";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

export interface AccessConfig {
  verify: (token: string) => Promise<boolean>;
}

const PUBLIC_ROUTES = new Set(["GET /health", "POST /webhooks/plaid"]);

const jwtVerifier =
  (keys: JWTVerifyGetKey, expected: { audience: string; issuer: string }) => (token: string) =>
    jwtVerify(token, keys, { ...expected, algorithms: ["RS256"] }).then(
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
}): AccessConfig | null => {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  return { verify: jwtVerifier(jwksFor(issuer), { audience: env.ACCESS_AUD, issuer }) };
};

export const accessGuard =
  <E extends object>(
    config: (env: E) => AccessConfig | null,
    verified?: (c: Context<{ Bindings: E }>, jwt: string) => void,
  ): MiddlewareHandler<{ Bindings: E }> =>
  async (c, next) => {
    if (PUBLIC_ROUTES.has(`${c.req.method} ${c.req.path}`)) return next();
    const cfg = config(c.env);
    if (!cfg) return c.json({ error: "access not configured" }, 503);
    const jwt = c.req.header("cf-access-jwt-assertion");
    if (!jwt || !(await cfg.verify(jwt))) return c.json({ error: "unauthorized" }, 401);
    verified?.(c, jwt);
    return next();
  };
