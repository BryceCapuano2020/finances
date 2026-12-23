const REST_MS = 60_000;

export type BankSyncPhase = "idle" | "running" | "resting";

interface Steps {
  stillRunning?: () => Promise<boolean>;
  takeIn: () => Promise<void>;
  failed: (error: unknown) => void;
}

type Start = () => Promise<{ status: string }>;

export const createBankSync = () => {
  let phase: BankSyncPhase = "idle";
  let rest: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const set = (next: BankSyncPhase) => {
    phase = next;
    for (const listener of listeners) listener();
  };
  const run = async (start: Start, { stillRunning, takeIn, failed }: Steps) => {
    clearTimeout(rest);
    set("running");
    let finished = false;
    try {
      if ((await start()).status === "running")
        await (await import("./syncWaits.ts")).untilFinished(stillRunning);
      finished = true;
      set("resting");
      rest = setTimeout(() => set("idle"), REST_MS);
      await takeIn();
    } catch (error) {
      if (!finished) set("idle");
      failed(error);
    }
  };
  return {
    press: async (start: Start, steps: Steps) => {
      if (phase === "idle") await run(start, steps);
    },
    follow: async (steps: Steps) => {
      if (phase !== "running") await run(async () => ({ status: "running" }), steps);
    },
    phase: () => phase,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

export const bankSync = createBankSync();
