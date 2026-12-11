import type { LedgerStore } from "@finances/core";
import { Hono } from "hono";

export const ledgerRoutes = (_store: () => LedgerStore) => new Hono();
