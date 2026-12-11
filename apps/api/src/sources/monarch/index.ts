import type { Source } from "@finances/core";
import { Hono } from "hono";
import type { Env } from "../../env.ts";

export const monarchSource = (_env: Env): Source => ({
  name: "monarch",
  sync: () => Promise.reject(new Error("monarchSource not implemented")),
});

export const monarchAuthRoutes = () => new Hono<{ Bindings: Env }>();
