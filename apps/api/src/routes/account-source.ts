import type { IsoDate } from "@finances/core";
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

export const isClose = (body: unknown): body is { closed: unknown } =>
  typeof body === "object" && body !== null && "closed" in body;

export const closeUnlisted = async (
  store: OverridableLedger,
  id: string,
  body: { closed: unknown },
  today: IsoDate,
) => {
  if (body.closed !== true || Object.keys(body).length !== 1)
    return badRequest('body must be {"closed":true}');
  const outcome = await store.closeAccount(id, today);
  if (!outcome.ok)
    return outcome.code === "not_found"
      ? notFound("account")
      : Response.json({ error: outcome.message }, { status: 409 });
  return Response.json({ changeId: outcome.plan.changeId });
};

export const isPart = (body: unknown): body is { part: unknown; closes?: unknown } =>
  typeof body === "object" && body !== null && "part" in body;

export const replaceByPart = async (
  store: OverridableLedger,
  id: string,
  { part, closes = false }: { part: unknown; closes?: unknown },
) => {
  if (typeof part !== "string" || typeof closes !== "boolean")
    return badRequest('body must be {"part":id,"closes":boolean}');
  const [first] = (await store.accountBalances())
    .filter((b) => b.accountId === part)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!first)
    return Response.json({ error: "The bank has sent no balance yet" }, { status: 409 });
  const outcome = await store.replaceAccount({
    account: id,
    parts: [part],
    closes,
    on: first.date,
    cents: first.balanceCents,
  });
  if (!outcome.ok)
    return outcome.code === "not_found"
      ? notFound("account")
      : Response.json({ error: outcome.message }, { status: 409 });
  return Response.json({ changeId: outcome.plan.changeId });
};
