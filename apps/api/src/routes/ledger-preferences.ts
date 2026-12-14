import { describePreferences, type Preferences, parsePreferencePatch } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { badRequest } from "./ledger-respond.ts";

const listed = (values: Preferences) => ({ preferences: describePreferences(values) });

export const ledgerPreferenceRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/preferences", async (c) => c.json(listed(await store().preferences())));

  app.patch("/preferences", async (c) => {
    const parsed = parsePreferencePatch(await c.req.json().catch(() => null));
    if (!parsed.ok) return badRequest(parsed.error);
    return c.json(listed(await store().savePreferences(parsed.patch)));
  });

  return app;
};
