import type { MiddlewareHandler } from "hono";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const EXEMPT_ROUTES = new Set(["POST /webhooks/plaid"]);
const TRUSTED_SITES = new Set(["same-origin", "none"]);

const sameOrigin = (site: string | undefined, origin: string | undefined, appOrigin: string) =>
  site ? TRUSTED_SITES.has(site) : origin === appOrigin;

const carriesNoCookie = (cookie: string | undefined) => !cookie;

export const sameOriginWrites =
  <E extends object>(appOrigin: (env: E) => string): MiddlewareHandler<{ Bindings: E }> =>
  async (c, next) => {
    if (SAFE_METHODS.has(c.req.method) || EXEMPT_ROUTES.has(`${c.req.method} ${c.req.path}`))
      return next();
    if (
      !carriesNoCookie(c.req.header("cookie")) &&
      !sameOrigin(c.req.header("sec-fetch-site"), c.req.header("origin"), appOrigin(c.env))
    )
      return c.json({ error: "cross-site request refused" }, 403);
    const type = c.req.header("content-type") ?? "";
    const hasBody = c.req.header("content-length") !== "0" && c.req.raw.body !== null;
    if (hasBody && !type.startsWith("application/json"))
      return c.json({ error: "JSON body required" }, 415);
    return next();
  };
