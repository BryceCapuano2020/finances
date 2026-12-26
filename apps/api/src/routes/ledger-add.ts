import {
  addTransaction,
  correctBalance,
  type IsoDate,
  NEW_HAND_ACCOUNTS,
  type NewHandAccount,
  newHandId,
  newHandName,
} from "@finances/core";
import { Hono } from "hono";
import { addedRow } from "../db/added-row.ts";
import type { OverridableLedger } from "../db/ledger.ts";
import { isoDate } from "../parse.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

const CLIENT_ID = /^hand:[0-9a-f-]{36}$/;

const clientId = (value: unknown): string | null | undefined =>
  value === undefined ? undefined : CLIENT_ID.test(String(value)) ? String(value) : null;

interface Body {
  id?: unknown;
  account_id?: unknown;
  new_account?: unknown;
  date?: unknown;
  amount_cents?: unknown;
  merchant?: unknown;
  category_id?: unknown;
  balance_now_cents?: unknown;
}

export const ledgerAddRoutes = (
  store: () => OverridableLedger,
  today: (c: { env: unknown }) => IsoDate,
) => {
  const app = new Hono();

  app.post("/transactions", async (c) => {
    const body = ((await c.req.json().catch(() => null)) ?? {}) as Body;
    const { account_id, amount_cents, merchant, category_id } = body;
    const date = isoDate(typeof body.date === "string" ? body.date : undefined);
    const made = NEW_HAND_ACCOUNTS.find((t): t is NewHandAccount => t === body.new_account);
    if (typeof merchant !== "string" || !Number.isSafeInteger(amount_cents) || !date)
      return badRequest("body needs date, amount_cents and merchant");
    if (!made && typeof account_id !== "string") return badRequest("body needs an account");
    if (category_id !== undefined && category_id !== null && typeof category_id !== "string")
      return badRequest("category_id must be an id");
    const id = clientId(body.id);
    if (id === null) return badRequest("id must be a hand id");
    const now = body.balance_now_cents;
    if (now !== undefined && !Number.isSafeInteger(now))
      return badRequest("balance_now_cents must be cents");
    const row = await addedRow(store(), today(c), {
      account_id: made ? newHandId(Date.now(), crypto.randomUUID()) : (account_id as string),
      amount_cents: amount_cents as number,
      merchant,
      date,
      id,
      ...(typeof category_id === "string" ? { category_id } : {}),
    });
    const outcome = await store().run(addTransaction, {
      ...row,
      ...(made
        ? {
            new_account: {
              name: newHandName(made),
              type: made,
              ...(now === undefined ? {} : { balance_now_cents: now as number }),
            },
          }
        : {}),
    });
    if (outcome.ok) return c.json({ changeId: outcome.plan.changeId });
    return outcome.message === "account not found"
      ? notFound("account")
      : badRequest(outcome.message);
  });

  app.post("/accounts/:id/balance", async (c) => {
    const body = ((await c.req.json().catch(() => null)) ?? {}) as {
      id?: unknown;
      balance_cents?: unknown;
    };
    const id = clientId(body.id);
    if (id === null) return badRequest("id must be a hand id");
    if (!Number.isSafeInteger(body.balance_cents)) return badRequest("body needs balance_cents");
    const outcome = await store().run(correctBalance, {
      account_id: c.req.param("id"),
      balance_cents: body.balance_cents,
      today: today(c),
      once: id,
    });
    if (outcome.ok) return c.json({ changeId: outcome.plan.changeId });
    return outcome.message === "account not found"
      ? notFound("account")
      : badRequest(outcome.message);
  });

  return app;
};
