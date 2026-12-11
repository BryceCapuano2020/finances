import type { Source } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../../env.ts";

export const plaidSource = (_env: Env): Source => ({
  name: "plaid",
  sync: () => Promise.reject(new Error("plaidSource not implemented")),
});

export const plaidRoutes = () => new Hono<{ Bindings: Env }>();

export const plaidWebhook = () => new Hono<{ Bindings: Env }>();
