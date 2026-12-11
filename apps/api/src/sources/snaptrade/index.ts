import type { Source } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../../env.ts";

export const snaptradeSource = (_env: Env): Source => ({
  name: "snaptrade",
  sync: () => Promise.reject(new Error("snaptradeSource not implemented")),
});

export const snaptradeAuthRoutes = () => new Hono<{ Bindings: Env }>();
