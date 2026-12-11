import type { BaselineStore, SpendLedger } from "@finances/core";
import { Hono } from "hono";

export const baselineRoutes = (
  _store: () => BaselineStore,
  _token: () => string,
  _spend: () => SpendLedger,
) => new Hono();
