import { type Preferences, withDefaults } from "@finances/core";
import { patchJson } from "../api.ts";
import { useData } from "../data.tsx";

export const usePreferences = () => {
  const { snapshot, editSnapshot } = useData();
  const values = withDefaults(snapshot.preferences ?? {});
  const save = (patch: Partial<Preferences>) =>
    editSnapshot(
      (s) => ({ ...s, preferences: { ...withDefaults(s.preferences ?? {}), ...patch } }),
      () => patchJson("/api/preferences", patch),
    );
  return { values, save };
};
