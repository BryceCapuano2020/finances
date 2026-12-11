import type { BaselineStore, PaperRun, Proposal, SpendLedger } from "@finances/core";
import { Hono } from "hono";
import type { AccessVariables } from "../access.ts";
import { recordRun } from "../db/baseline.ts";
import { boundedInt } from "../parse.ts";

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

export const parseRun = (v: unknown): PaperRun | null => {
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

const limit = boundedInt({ min: 1, max: MAX_LIMIT, fallback: DEFAULT_LIMIT });

export const baselineRoutes = (store: () => BaselineStore, spend: () => SpendLedger) =>
  new Hono<{ Variables: AccessVariables }>()
    .post("/runs", async (c) => {
      if (!c.get("machine")) return c.json({ error: "forbidden" }, 403);
      const run = parseRun(await c.req.json().catch(() => null));
      if (!run) return c.json({ error: "invalid run" }, 400);
      await recordRun(store(), spend(), run);
      return c.json({ id: run.id }, 201);
    })
    .get("/runs", async (c) => {
      const n = limit(c.req.query("limit"));
      if (n === null) return c.json({ error: "invalid limit" }, 400);
      return c.json(await store().runs(n));
    });
