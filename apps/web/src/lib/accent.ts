import type { Preferences } from "@finances/core";

let wanted: Preferences["accent"] = "gold";

export const setAccent = (name: Preferences["accent"]) => {
  if (name === wanted) return;
  wanted = name;
  void import("./accentColors.ts").then(
    (m) => m.applyAccent(wanted),
    () => {
      wanted = "gold";
    },
  );
};
