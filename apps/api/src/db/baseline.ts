import type { BaselineStore, PaperRun, SpendLedger } from "@finances/core";

const DEDUPE_WINDOW = 260;

interface Row {
  id: string;
  run_at: string;
  strategy: string;
  model: string;
  equity_cents: number;
  benchmark_symbol: string;
  benchmark_equity_cents: number;
  llm_cost_cents: number;
  proposals_json: string;
}

const toRun = (r: Row): PaperRun => ({
  id: r.id,
  runAt: r.run_at,
  strategy: r.strategy,
  model: r.model,
  equityCents: r.equity_cents,
  benchmarkSymbol: r.benchmark_symbol,
  benchmarkEquityCents: r.benchmark_equity_cents,
  llmCostCents: r.llm_cost_cents,
  proposals: JSON.parse(r.proposals_json),
});

export const d1Baseline = (db: D1Database): BaselineStore => ({
  async saveRun(run) {
    await db
      .prepare(
        "INSERT OR REPLACE INTO paper_runs (id, run_at, strategy, model, equity_cents, benchmark_symbol, benchmark_equity_cents, llm_cost_cents, proposals_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        run.id,
        run.runAt,
        run.strategy,
        run.model,
        run.equityCents,
        run.benchmarkSymbol,
        run.benchmarkEquityCents,
        run.llmCostCents,
        JSON.stringify(run.proposals),
      )
      .run();
  },
  async runs(limit) {
    const { results } = await db
      .prepare("SELECT * FROM paper_runs ORDER BY run_at DESC LIMIT ?")
      .bind(limit)
      .all<Row>();
    return results.map(toRun);
  },
});

export const recordRun = async (store: BaselineStore, spend: SpendLedger, run: PaperRun) => {
  const seen = (await store.runs(DEDUPE_WINDOW)).some((r) => r.id === run.id);
  await store.saveRun(run);
  if (!seen)
    await spend.record({
      at: run.runAt,
      feature: "baseline",
      model: run.model,
      costCents: run.llmCostCents,
    });
};
