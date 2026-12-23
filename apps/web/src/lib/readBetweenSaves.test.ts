import { describe, expect, it } from "vitest";
import { createWriteTracker, readBetweenSaves } from "./writeTracker.ts";

const randoms = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
};

const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

const play = async (seed: number) => {
  const random = randoms(seed);
  const tracker = createWriteTracker();
  const server = new Set<number>();
  const screen = new Set<number>();
  const saving: number[] = [];
  const answers: (() => void)[] = [];
  const wrong: string[] = [];
  let saves = 0;
  let asked = 0;
  let done = 0;
  const holds: (() => void)[] = [];
  const step = async (kind: number) => {
    if (kind === 0) {
      tracker.start();
      screen.add(saves);
      saving.push(saves++);
    } else if (kind === 1 && saving.length) {
      const [save = 0] = saving.splice(random(saving.length), 1);
      server.add(save);
      tracker.finish();
    } else if (kind === 2) {
      asked++;
      void readBetweenSaves(
        tracker,
        () => {
          if (tracker.busy() || holds.length) wrong.push(`seed ${seed} read over another`);
          const then = [...server];
          return new Promise<number[]>((resolve) => answers.push(() => resolve(then)));
        },
        (read) => {
          const lost = [...screen].filter((save) => !read.includes(save));
          if (lost.length) wrong.push(`seed ${seed} took ${lost} off`);
          for (const save of read) screen.add(save);
        },
      ).then(() => done++);
    } else if (kind === 3) {
      holds.push(tracker.hold());
    } else if (kind === 4) {
      holds.splice(random(holds.length || 1), 1)[0]?.();
    } else if (kind === 5) {
      tracker.start();
      screen.add(saves);
      server.add(saves++);
      tracker.finish();
      void readBetweenSaves(
        tracker,
        async () => [...server],
        () => {},
      );
    } else if (answers.length) {
      answers.splice(random(answers.length), 1)[0]?.();
    }
    await settle();
  };
  for (let i = random(30); i >= 0; i--) await step(random(7));
  for (let i = 0; (saving.length || holds.length || answers.length) && i < 500; i++) {
    await step(saving.length ? 1 : holds.length ? 4 : 6);
  }
  if (done !== asked) wrong.push(`seed ${seed} left ${asked - done} reads unfinished`);
  return wrong;
};

describe("a read between saves", () => {
  it("never takes a save off the screen, and still ends, in any order", async () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 3_000; seed++) wrong.push(...(await play(seed)));
    expect(wrong).toEqual([]);
  }, 60_000);
});
