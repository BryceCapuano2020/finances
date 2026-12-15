import { parseServerTiming } from "@finances/core";
import { APP_TIMING } from "./constants.ts";

interface RequestSample {
  startedAt: number;
  serverMs: number;
  done: boolean;
  finished: Promise<void>;
}

export interface ServerCost {
  requests: number;
  serverMs: number;
}

const serverMsOf = (header: string | null): number => {
  const entries = parseServerTiming(header);
  const app = entries.find((e) => e.name === APP_TIMING)?.dur;
  return app ?? Math.max(0, ...entries.map((e) => e.dur ?? 0));
};

export const createRequestLog = (retainMs: number, now: () => number = () => performance.now()) => {
  let samples: RequestSample[] = [];
  const inside = (from: number, to: number) =>
    samples.filter((s) => s.startedAt >= from && s.startedAt <= to);
  const cost = (found: RequestSample[]): ServerCost => ({
    requests: found.length,
    serverMs: found.reduce((sum, s) => sum + s.serverMs, 0),
  });
  return {
    begin(startedAt: number): (serverTiming: string | null) => void {
      let resolve = () => {};
      const sample: RequestSample = {
        startedAt,
        serverMs: 0,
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
        resolve();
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
