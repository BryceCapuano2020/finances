import { patchJson } from "../../api.ts";
import { createKeyedQueue } from "../../lib/serialQueue.ts";
import { inBackground } from "../../telemetry/index.ts";
import type { ReviewPatch } from "./undo.ts";

// Writes to one transaction go out in order, so an Undo never lands before the write it undoes.
const transactionQueue = createKeyedQueue();

// A queued job starts after the caller's turn has ended, so the caller's background scope is gone
// by then. A write the screen does not wait for says so here, inside the job, and its request is
// not counted against the action that started it.
export const writeTransaction = (id: string, patch: ReviewPatch, background = false) =>
  transactionQueue(id, () => {
    const send = () => patchJson(`/api/transactions/${id}`, patch);
    return background ? inBackground(send) : send();
  });
