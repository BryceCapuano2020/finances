import type { BaselineStore, PaperRun, Proposal, SpendLedger } from "@finances/core";
import { Hono } from "hono";

const DEFAULT_LIMIT = 26;
const MAX_LIMIT = 260;

const isText = (v: unknown): v is string => typeof v === "string";
const isCents = (v: unknown): v is number => Number.isSafeInteger(v);

const isProposal = (v: unknown): v is Proposal => {
  const p = v as Record<string, unknown> | null;
  return (
    typeof p === "object" &&
    p !== null &&
    isText(p.symbol) &&
    p.symbol !== "" &&
    (p.side === "buy" || p.side === "sell") &&
    isCents(p.notionalCents) &&
    (p.notionalCents as number) >= 0 &&
    isText(p.thesis) &&
    isText(p.exitCondition)
  );
};

const parseRun = (v: unknown): PaperRun | null => {
  const r = v as Record<string, unknown> | null;
  if (typeof r !== "object" || r === null || Array.isArray(r)) return null;
  const ok =
    isText(r.id) &&
    r.id !== "" &&
    isText(r.runAt) &&
    !Number.isNaN(Date.parse(r.runAt)) &&
    isText(r.strategy) &&
    isText(r.model) &&
    isCents(r.equityCents) &&
    isText(r.benchmarkSymbol) &&
    isCents(r.benchmarkEquityCents) &&
    isCents(r.llmCostCents) &&
    (r.llmCostCents as number) >= 0 &&
    Array.isArray(r.proposals) &&
    r.proposals.every(isProposal);
  return ok ? (r as unknown as PaperRun) : null;
};

const digest = async (s: string) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

const safeEqual = async (a: string, b: string) => {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
};

const parseLimit = (raw: string | undefined) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_LIMIT) : DEFAULT_LIMIT;
};

export const baselineRoutes = (
  store: () => BaselineStore,
  token: () => string,
  spend: () => SpendLedger,
) => {
  const app = new Hono();

  app.post("/runs", async (c) => {
    const expected = token();
    const header = c.req.header("authorization") ?? "";
    const given = header.startsWith("Bearer ") ? header.slice(7) : "";
    const authorized = (await safeEqual(given, expected)) && expected !== "";
    if (!authorized) return c.json({ error: "unauthorized" }, 401);
    const run = parseRun(await c.req.json().catch(() => null));
    if (!run) return c.json({ error: "invalid run" }, 400);
    const seen = (await store().runs(MAX_LIMIT)).some((r) => r.id === run.id);
    await store().saveRun(run);
    if (!seen)
      await spend().record({
        at: run.runAt,
        feature: "baseline",
        model: run.model,
        costCents: run.llmCostCents,
      });
    return c.json({ id: run.id }, 201);
  });

  app.get("/runs", async (c) => c.json(await store().runs(parseLimit(c.req.query("limit")))));

  return app;
};
