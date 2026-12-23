import { type Preferences, withDefaults } from "@finances/core";
import { useData } from "../data.tsx";
import { savePreferences } from "../lib/preferenceWrites.ts";

export const usePreferences = () => {
  const { snapshot, editSnapshot } = useData();
  const values = withDefaults(snapshot.preferences ?? {});
  const save = (patch: Partial<Preferences>) =>
    editSnapshot(
      (s) => ({ ...s, preferences: { ...withDefaults(s.preferences ?? {}), ...patch } }),
      () => savePreferences(patch),
    );
  return { values, save };
};
