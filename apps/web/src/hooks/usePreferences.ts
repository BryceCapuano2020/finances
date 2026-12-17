import { type Preferences, withDefaults } from "@finances/core";
import { patchJson } from "../api.ts";
import { useData } from "../data.tsx";
import { createSerialQueue } from "../lib/serialQueue.ts";

// Preference saves go out one at a time so the last choice is the last write.
const queue = createSerialQueue();

export const usePreferences = () => {
  const { snapshot, editSnapshot } = useData();
  const values = withDefaults(snapshot.preferences ?? {});
  const save = (patch: Partial<Preferences>) =>
    editSnapshot(
      (s) => ({ ...s, preferences: { ...withDefaults(s.preferences ?? {}), ...patch } }),
      () => queue(() => patchJson("/api/preferences", patch)),
    );
  return { values, save };
};
