import type { Preferences } from "@finances/core";

const NAMES = ["accent", "accent-ink", "accent-text", "on-accent", "accent-line", "accent-soft"];

export const ACCENTS: Record<Preferences["accent"], readonly string[]> = {
  gold: ["#c8961e", "#6e510c", "#7a5a0c", "#16130e", "#a37812", "#efe0bf"],
  blue: ["#6c9ce8", "#173f80", "#1f55a8", "#16130e", "#2a66c4", "#dbe7fa"],
  indigo: ["#8f97ea", "#2a3184", "#3b45ab", "#16130e", "#4652c4", "#e2e4fa"],
  purple: ["#b98ad8", "#55287a", "#6d3896", "#16130e", "#7e45a8", "#eee0f6"],
  brown: ["#c4916a", "#5c3a20", "#7b4c2c", "#16130e", "#8c5a38", "#f0e2d7"],
  slate: ["#8d9db3", "#2f3b4c", "#43526a", "#16130e", "#55657a", "#e2e7ee"],
};

export const applyAccent = (name: Preferences["accent"]) => {
  const { style } = document.documentElement;
  if (name === "gold") style.removeProperty("--accent-hover");
  else style.setProperty("--accent-hover", `color-mix(in srgb, ${ACCENTS[name][0]} 90%, #000)`);
  NAMES.forEach((token, i) => {
    if (name === "gold") style.removeProperty(`--${token}`);
    else style.setProperty(`--${token}`, ACCENTS[name][i] ?? "");
  });
};
