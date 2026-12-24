import { displayPagePreferences, PREFERENCES, withDefaults } from "@finances/core";
import type { View } from "../context.ts";

const display: View = ({ snapshot }) => {
  const values = withDefaults(snapshot.preferences ?? {});
  return {
    rows: displayPagePreferences().map((key) => ({
      key,
      label: PREFERENCES[key].label,
      on: values[key] === true,
    })),
  };
};

export const displayViews: Record<string, View> = { display };
