const isApplePlatform = (): boolean =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const modKeyLabel = (): string => (isApplePlatform() ? "⌘" : "Ctrl");
