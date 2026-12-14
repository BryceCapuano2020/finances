import type { OverridableLedger } from "../db/ledger.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

export const isSourceChange = (body: unknown): body is { source: unknown } =>
  typeof body === "object" && body !== null && "source" in body;

export const keepByStatement = async (
  store: OverridableLedger,
  id: string,
  body: { source: unknown },
) => {
  if (body.source !== "manual" || Object.keys(body).length !== 1)
    return badRequest('body must be {"source":"manual"}');
  const outcome = await store.keepByStatement(id);
  if (!outcome.ok)
    return outcome.code === "not_found"
      ? notFound("account")
      : Response.json({ error: outcome.message }, { status: 409 });
  const account = (await store.accounts()).find((a) => a.id === id);
  return Response.json(account);
};
