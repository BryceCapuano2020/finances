import { billMarks, entryFor, type Snapshot, withEntries } from "@finances/core";
import { type Change, request } from "./change.ts";
import { findRow, type World } from "./world.ts";

const marked =
  (target: Parameters<typeof billMarks>[1], isBill: boolean) =>
  (s: Snapshot): Snapshot =>
    withEntries(s, billMarks(s.schedule ?? [], target, isBill));

export const addBillChange = (world: World, id: string): Change => ({
  label: null,
  apply: marked({ charge: findRow(world, id) }, true),
  requests: [request("POST", "api/recurring/bills", { transactionId: id, isBill: true })],
});

export const recurringChange = (world: World, id: string, on: boolean): Change => {
  const entry = entryFor(world.snapshot.schedule ?? [], findRow(world, id));
  if (!entry) throw new Error("Not recurring");
  return {
    label: null,
    apply: marked({ billId: entry.id }, on),
    requests: [
      request("POST", "api/schedule/decide", {
        decisions: [{ id: entry.id, decision: on ? "confirm" : "dismiss" }],
      }),
    ],
  };
};
