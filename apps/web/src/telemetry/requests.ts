import { parseServerTiming } from "@finances/core";
import { TOTAL_TIMING } from "./constants.ts";

interface RequestSample {
  startedAt: number;
  serverMs: number;
}

export interface ServerCost {
  requests: number;
  serverMs: number;
}

export const createRequestLog = (retainMs: number, now: () => number = () => performance.now()) => {
  let samples: RequestSample[] = [];
  return {
    record(startedAt: number, serverTiming: string | null): void {
      const serverMs = parseServerTiming(serverTiming).find((e) => e.name === TOTAL_TIMING)?.dur;
      samples = [...samples, { startedAt, serverMs: serverMs ?? 0 }].filter(
        (s) => s.startedAt >= now() - retainMs,
      );
    },
    within(from: number, to: number): ServerCost {
      const inside = samples.filter((s) => s.startedAt >= from && s.startedAt <= to);
      return { requests: inside.length, serverMs: inside.reduce((sum, s) => sum + s.serverMs, 0) };
    },
  };
};
