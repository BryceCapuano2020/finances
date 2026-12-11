import { LLM_MONTHLY_CAP_CENTS, remainingCents, type SpendLedger } from "@finances/core";
import { Hono } from "hono";

export const llmRoutes = (spend: () => SpendLedger, now: () => Date = () => new Date()) =>
  new Hono().get("/budget", async (c) => {
    const month = now().toISOString().slice(0, 7);
    const spentCents = await spend().monthTotal(month);
    return c.json({
      month,
      capCents: LLM_MONTHLY_CAP_CENTS,
      spentCents,
      remainingCents: remainingCents(spentCents),
    });
  });
