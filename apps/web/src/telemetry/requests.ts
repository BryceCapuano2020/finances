import { parseServerTiming } from "@finances/core";
import { APP_TIMING } from "./constants.ts";

interface RequestSample {
  startedAt: number;
  background: boolean;
  serverMs: number;
  settledAt: number;
  done: boolean;
  finished: Promise<void>;
}

export interface ServerCost {
  requests: number;
  backgroundRequests: number;
  serverMs: number;
  settledAt: number;
}

const afterNextFrame = (paint: () => void): void => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => paint());
  else setTimeout(paint);
};

const serverMsOf = (header: string | null): number => {
  const entries = parseServerTiming(header);
  const app = entries.find((e) => e.name === APP_TIMING)?.dur;
  return app ?? Math.max(0, ...entries.map((e) => e.dur ?? 0));
};

export const createRequestLog = (
  retainMs: number,
  now: () => number = () => performance.now(),
  nextFrame: (paint: () => void) => void = afterNextFrame,
) => {
  let samples: RequestSample[] = [];
  const inside = (from: number, to: number) =>
    samples.filter((s) => s.startedAt >= from && s.startedAt <= to);
  const cost = (found: RequestSample[]): ServerCost => ({
    requests: found.length,
    serverMs: found.reduce((sum, s) => sum + s.serverMs, 0),
    backgroundRequests: found.filter((s) => s.background).length,
    settledAt: Math.max(0, ...found.filter((s) => !s.background).map((s) => s.settledAt)),
  });
  return {
    begin(startedAt: number, background = false): (serverTiming: string | null) => void {
      let resolve = () => {};
      const sample: RequestSample = {
        startedAt,
        background,
        serverMs: 0,
        settledAt: 0,
        done: false,
        finished: new Promise<void>((r) => {
          resolve = r;
        }),
      };
      samples = [...samples.filter((s) => !s.done || s.startedAt >= now() - retainMs), sample];
      return (serverTiming) => {
        if (sample.done) return;
        sample.done = true;
        sample.serverMs = serverMsOf(serverTiming);
        nextFrame(() => {
          sample.settledAt = now();
          resolve();
        });
      };
    },
    within: (from: number, to: number): ServerCost => cost(inside(from, to)),
    async settled(from: number, to: number, maxWaitMs: number): Promise<ServerCost> {
      const found = inside(from, to);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((r) => {
        timer = setTimeout(r, maxWaitMs);
      });
      await Promise.race([Promise.all(found.map((s) => s.finished)), timeout]);
      clearTimeout(timer);
      return cost(found);
    },
  };
};
