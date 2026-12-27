import {
  type DisplayRoom,
  displayPagePreferences,
  PREFERENCES,
  type PreferenceKey,
  type Preferences,
  periodCompareAvailability,
  periodOf,
  roomPreferences,
  withDefaults,
} from "@finances/core";
import { accentPair } from "../accent-colors.ts";
import { prepare, type View } from "../context.ts";

const ROOMS: [DisplayRoom, string][] = [
  ["spending", "Spending"],
  ["transactions", "Transactions"],
];

export const COMPARE_LABEL = "Compare with last year";

const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export const display: View = (context) => {
  const { snapshot, today, historyFrom } = prepare(context);
  const values = withDefaults(snapshot.preferences ?? {});
  const row = (key: PreferenceKey) => {
    if (key !== "compareTo")
      return {
        key,
        label: PREFERENCES[key].label,
        on: values[key] === true,
        enabled: true,
        note: null,
      };
    const on = values.compareTo === "lastYear";
    const { lastYear } = periodCompareAvailability(
      snapshot,
      periodOf("month", today),
      today,
      historyFrom,
    );
    return {
      key,
      label: COMPARE_LABEL,
      on,
      enabled: on || lastYear,
      note: lastYear ? null : "Not available",
    };
  };
  const rooms = ROOMS.map(([room, title]) => ({
    title,
    rows: roomPreferences(room).map(row),
    accent: null,
  }));
  const color = {
    title: "Color",
    rows: [],
    accent: {
      key: "accent",
      label: PREFERENCES.accent.label,
      options: PREFERENCES.accent.values.map((name: Preferences["accent"]) => ({
        value: name,
        label: capitalized(name),
        swatch: accentPair(name),
        selected: values.accent === name,
      })),
    },
  };
  const rest = { title: "Money", rows: displayPagePreferences().map(row), accent: null };
  return { sections: [...rooms, color, rest] };
};

export const displayViews: Record<string, View> = { display };
