import {
  addTransaction,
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

interface Body {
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
    const now = body.balance_now_cents;
    if (now !== undefined && !Number.isSafeInteger(now))
      return badRequest("balance_now_cents must be cents");
    const row = await addedRow(store(), today(c), {
      account_id: made ? newHandId(Date.now(), crypto.randomUUID()) : (account_id as string),
      amount_cents: amount_cents as number,
      merchant,
      date,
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

  return app;
};
