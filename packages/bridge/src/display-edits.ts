import {
  displayPagePreferences,
  PREFERENCES,
  type PreferenceKey,
  type Preferences,
  roomPreferences,
  withDefaults,
} from "@finances/core";
import { COMPARE_LABEL } from "@finances/views/display/index";
import type { Change } from "./change.ts";
import type { Makers } from "./edits.ts";
import { flag, type Input, text } from "./input.ts";
import { preferencesChange } from "./preference-changes.ts";
import type { World } from "./world.ts";

const switches = (): PreferenceKey[] => [
  ...roomPreferences("spending"),
  ...roomPreferences("transactions"),
  ...displayPagePreferences(),
];

const labelOf = (key: PreferenceKey, value: unknown): string => {
  const label = key === "compareTo" ? COMPARE_LABEL : PREFERENCES[key].label;
  if (key === "accent") return `${label} saved`;
  return `${label} ${value === true || value === "lastYear" ? "on" : "off"}`;
};

const save = <K extends PreferenceKey>(world: World, key: K, value: Preferences[K]): Change => {
  const before = withDefaults(world.snapshot.preferences ?? {})[key];
  return {
    ...preferencesChange({ [key]: value }),
    label: labelOf(key, value),
    undo: (_, later) => save(later, key, before),
  };
};

const chosen = (world: World, input: Input): Change => {
  const key = text(input, "key");
  if (key === "accent") {
    const value = PREFERENCES.accent.values.find((v) => v === input.value);
    if (!value) throw new Error("Not an accent color");
    return save(world, key, value);
  }
  const known = switches().find((k) => k === key);
  if (!known) throw new Error("Not a display preference");
  const on = flag(input, "on");
  return known === "compareTo"
    ? save(world, known, on ? "lastYear" : "usual")
    : save(world, known, on);
};

export const displayMakers: Makers = {
  display: ({ world }, input) => chosen(world, input),
};
