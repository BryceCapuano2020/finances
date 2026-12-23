import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { captureHeld, holdOverReads } from "./heldChanges.ts";
import type { Snapshot } from "./merchant.ts";

const events = fc.array(
  fc.record({
    kind: fc.constantFrom("read", "answer", "hold", "sent", "drop"),
    pick: fc.nat(20),
  }),
  { maxLength: 30 },
);

const marked = (id: number) => (s: Snapshot) =>
  ({ ...s, tags: [...(s.tags ?? []), { id: `${id}`, name: "" }] }) as Snapshot;

describe("changes held over reads", () => {
  it("are on every read that may lack them, in any order", () => {
    fc.assert(
      fc.property(events, (order) => {
        let now = 0;
        const merges: {
          held: ReturnType<typeof holdOverReads>;
          sentAt: number;
          dropped: boolean;
        }[] = [];
        const reads: { apply: ReturnType<typeof captureHeld>; startedAt: number }[] = [];
        const play = ({ kind, pick }: (typeof order)[number]) => {
          now++;
          const merge = merges[pick % Math.max(merges.length, 1)];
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
            const [read] = reads.splice(pick % reads.length, 1);
            const shown = read?.apply({} as Snapshot).tags?.map((t) => t.id) ?? [];
            expect(shown).toEqual(
              merges.flatMap((m, i) =>
                !m.dropped && m.sentAt > (read?.startedAt ?? 0) ? [`${i}`] : [],
              ),
            );
          }
        };
        try {
          order.forEach(play);
        } finally {
          for (const m of merges) m.held.drop();
        }
      }),
      { numRuns: 5_000 },
    );
  });
});
