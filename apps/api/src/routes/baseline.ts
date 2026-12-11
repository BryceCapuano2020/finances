import type { BaselineStore } from "@finances/core";
import { Hono } from "hono";

export const baselineRoutes = (_store: () => BaselineStore, _token: () => string) => new Hono();
