import { argsHash, LIMITS } from "../limits.ts";

const codeIn = async (request: Request) => {
  if (request.method !== "POST") return null;
  const form = await request
    .clone()
    .formData()
    .catch(() => null);
  if (form?.get("grant_type") !== "authorization_code") return null;
  const code = form.get("code");
  return typeof code === "string" && code ? code : null;
};

const inUse = () =>
  Response.json(
    { error: "invalid_grant", error_description: "Authorization code is already being exchanged" },
    { status: 400, headers: { "cache-control": "no-store" } },
  );

// The OAuth library reads a code from KV and marks it used later, so two requests sent at once
// can both pass. D1 lets only one of them claim the code. The claim ends with the request, so a
// later second use still reaches the library, which revokes the grant.
export const oneExchangeAtATime = async (
  db: D1Database,
  request: Request,
  next: () => Promise<Response>,
  now = new Date(),
) => {
  const code = await codeIn(request);
  if (!code) return next();
  const hash = await argsHash("authorization_code", code);
  const claim = await db
    .prepare(
      "INSERT INTO mcp_code_claims (code_hash, expires_at) VALUES (?, ?) ON CONFLICT DO NOTHING",
    )
    .bind(hash, new Date(now.getTime() + LIMITS.codeClaimTtlMs).toISOString())
    .run();
  if (!claim.meta.changes) return inUse();
  try {
    return await next();
  } finally {
    await db.prepare("DELETE FROM mcp_code_claims WHERE code_hash = ?").bind(hash).run();
  }
};
