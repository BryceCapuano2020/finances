import { displayPagePreferences, PREFERENCES, withDefaults } from "@finances/core";
import type { Change } from "./change.ts";
import type { Makers } from "./edits.ts";
import { flag, text } from "./input.ts";
import { preferencesChange } from "./preference-changes.ts";
import type { World } from "./world.ts";

const toggle = (world: World, key: string, on: boolean): Change => {
  const known = displayPagePreferences().find((k) => k === key);
  if (!known) throw new Error("Not a display preference");
  const before = withDefaults(world.snapshot.preferences ?? {})[known];
  return {
    ...preferencesChange({ [known]: on }),
    label: `${PREFERENCES[known].label} ${on ? "on" : "off"}`,
    undo: (_, later) => toggle(later, known, before === true),
  };
};

export const displayMakers: Makers = {
  display: ({ world }, input) => toggle(world, text(input, "key"), flag(input, "on")),
};
