import { type Preferences, withDefaults } from "@finances/core";
import { type Change, request } from "./change.ts";

export const preferencesChange = (set: Partial<Preferences>): Change => ({
  label: null,
  apply: (s) => ({ ...s, preferences: { ...withDefaults(s.preferences ?? {}), ...set } }),
  requests: [request("PATCH", "api/preferences", set)],
});
