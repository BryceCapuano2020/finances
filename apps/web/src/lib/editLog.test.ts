import { describe, expect, it } from "vitest";
import { createEditLog } from "./editLog.ts";

const randoms = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
};

const added = (id: number) => (rows: number[]) => [...rows, id];

const play = (seed: number) => {
  const random = randoms(seed);
  const log = createEditLog<number[]>();
  const server: number[] = [];
  log.read([]);
  const open: { id: number; refuse: () => void }[] = [];
  const wrong: string[] = [];
  let next = 0;
  for (let step = random(40); step >= 0; step--) {
    const kind = random(4);
    if (kind === 0) {
      open.push({ id: next, refuse: log.add(added(next)) });
      next++;
    } else if (kind === 1 && open.length) {
      const [edit] = open.splice(random(open.length), 1);
      if (edit) server.push(edit.id);
    } else if (kind === 2 && open.length) {
      open.splice(random(open.length), 1)[0]?.refuse();
    } else if (kind === 3 && !open.length) log.read([...server]);
    const due = [...server, ...open.map((e) => e.id)].sort();
    const shown = [...(log.replay() ?? [])].sort();
    if (shown.join() !== due.join()) wrong.push(`seed ${seed}: ${shown} for ${due}`);
  }
  return wrong;
};

describe("the edits since the last read", () => {
  it("replay as what the server said with the open and saved ones, in any order", () => {
    expect(Array.from({ length: 20_000 }, (_, i) => play(i + 1)).flat()).toEqual([]);
  });
});
