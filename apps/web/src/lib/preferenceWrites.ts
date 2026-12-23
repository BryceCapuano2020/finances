import type { Preferences } from "@finances/core";
import { patchJson } from "../api.ts";
import { createSerialQueue } from "./serialQueue.ts";

// Preference saves go out one at a time so the last choice is the last write.
const queue = createSerialQueue();

export const savePreferences = (patch: Partial<Preferences>) =>
  queue(() => patchJson("/api/preferences", patch));
