import { parseServerTiming } from "@finances/core";
import { APP_TIMING } from "./constants.ts";

interface RequestSample {
  startedAt: number;
  serverMs: number;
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
  return {
    record(startedAt: number, serverTiming: string | null): void {
      samples = [...samples, { startedAt, serverMs: serverMsOf(serverTiming) }].filter(
        (s) => s.startedAt >= now() - retainMs,
      );
    },
    within(from: number, to: number): ServerCost {
      const inside = samples.filter((s) => s.startedAt >= from && s.startedAt <= to);
      return { requests: inside.length, serverMs: inside.reduce((sum, s) => sum + s.serverMs, 0) };
    },
  };
};
