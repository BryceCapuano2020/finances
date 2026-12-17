const isApplePlatform = (): boolean =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Modifier prefix for a shortcut hint: ⌘K on Apple, Ctrl+K elsewhere. */
export const modKeyLabel = (): string => (isApplePlatform() ? "⌘" : "Ctrl+");
