import { handEntryBody, withHandEntry, withoutHandEntry } from "@finances/core";
import { entryOf } from "@finances/views/add-entry";
import { request } from "./change.ts";
import type { Makers } from "./edits.ts";

export const entryMakers: Makers = {
  addEntry: ({ world, today, localId }, input) => {
    const entry = entryOf(world.snapshot, today, input);
    const ids = { row: entry.id, account: `hand:${localId}` };
    return {
      label: `Added ${entry.merchant.trim()}`,
      apply: (s) => withHandEntry(s, entry, ids),
      requests: [request("POST", "api/transactions", handEntryBody(entry))],
      reread: true,
      undo: ([reply]) => ({
        label: null,
        apply: (s) => withoutHandEntry(s, ids),
        requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
        reread: true,
      }),
    };
  },
};
