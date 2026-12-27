import { describe, expect, it } from "vitest";
import { captureHeld, holdOverReads, holdsUnsent } from "./heldChanges.ts";
import type { Snapshot } from "./merchant.ts";

const KINDS = ["read", "answer", "hold", "sent", "drop"] as const;

const randoms = (seed: number) => {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
};

const marked = (id: number) => (s: Snapshot) =>
  ({ ...s, tags: [...(s.tags ?? []), { id: `${id}`, name: "" }] }) as Snapshot;

const play = (seed: number) => {
  const random = randoms(seed);
  const merges: { held: ReturnType<typeof holdOverReads>; sentAt: number; dropped: boolean }[] = [];
  const reads: { apply: ReturnType<typeof captureHeld>; startedAt: number }[] = [];
  const wrong: string[] = [];
  const steps = 1 + random(30);
  for (let now = 1; now <= steps; now++) {
    const kind = KINDS[random(KINDS.length)];
    const merge = merges[random(merges.length || 1)];
    if (kind === "read") reads.push({ apply: captureHeld(), startedAt: now });
    else if (kind === "hold")
      merges.push({
        held: holdOverReads(marked(merges.length)),
        sentAt: Number.POSITIVE_INFINITY,
        dropped: false,
      });
    else if (kind === "sent" && merge && !merge.dropped) {
      merge.held.sent();
      merge.sentAt = Math.min(merge.sentAt, now);
    } else if (kind === "drop" && merge) {
      merge.held.drop();
      merge.dropped = true;
    } else if (kind === "answer" && reads.length) {
      const [read] = reads.splice(random(reads.length), 1);
      const shown = read?.apply({} as Snapshot).tags?.map((t) => t.id) ?? [];
      const due = merges.flatMap((m, i) =>
        !m.dropped && m.sentAt > (read?.startedAt ?? 0) ? [`${i}`] : [],
      );
      if (shown.join() !== due.join()) wrong.push(`seed ${seed}: ${shown} for ${due}`);
    }
  }
  for (const m of merges) m.held.drop();
  return wrong;
};

describe("changes held over reads", () => {
  it("are on every read that may lack them, in any order", () => {
    expect(Array.from({ length: 20_000 }, (_, i) => play(i + 1)).flat()).toEqual([]);
  });
});

describe("holdsUnsent", () => {
  it("is true only while a held change has not been sent", () => {
    const before = holdsUnsent();
    const held = holdOverReads(marked(0));
    expect(holdsUnsent()).toBe(true);
    held.sent();
    expect(holdsUnsent()).toBe(before);
    held.drop();
  });
});
