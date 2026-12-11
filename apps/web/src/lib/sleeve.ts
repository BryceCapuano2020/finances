import type { PaperRun } from "@finances/core";

export interface SleeveSeries {
  dates: string[];
  sleeve: number[];
  benchmark: number[];
  gap: number;
  weeks: number;
}

const sorted = (runs: PaperRun[]): PaperRun[] =>
  [...runs].sort((a, b) => a.runAt.localeCompare(b.runAt));

export const latestRun = (runs: PaperRun[]): PaperRun | null => sorted(runs).at(-1) ?? null;

export const sleeveSeries = (runs: PaperRun[]): SleeveSeries => {
  const list = sorted(runs);
  const first = list[0];
  if (!first) return { dates: [], sleeve: [], benchmark: [], gap: 0, weeks: 0 };
  const sleeve = list.map((r) => r.equityCents / first.equityCents - 1);
  const benchmark = list.map((r) => r.benchmarkEquityCents / first.benchmarkEquityCents - 1);
  return {
    dates: list.map((r) => r.runAt.slice(0, 10)),
    sleeve,
    benchmark,
    gap: (sleeve.at(-1) ?? 0) - (benchmark.at(-1) ?? 0),
    weeks: list.length,
  };
};
