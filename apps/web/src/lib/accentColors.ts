import type { Preferences } from "@finances/core";
import { ACCENTS } from "@finances/views/accent-colors";

const NAMES = ["accent", "accent-ink", "accent-text", "on-accent", "accent-line", "accent-soft"];

export const applyAccent = (name: Preferences["accent"]) => {
  const { style } = document.documentElement;
  if (name === "gold") style.removeProperty("--accent-hover");
  else style.setProperty("--accent-hover", `color-mix(in srgb, ${ACCENTS[name][0]} 90%, #000)`);
  NAMES.forEach((token, i) => {
    if (name === "gold") style.removeProperty(`--${token}`);
    else style.setProperty(`--${token}`, ACCENTS[name][i] ?? "");
  });
};
