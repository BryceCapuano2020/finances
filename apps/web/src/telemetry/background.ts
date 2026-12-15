let depth = 0;

export const isBackground = (): boolean => depth > 0;

export const inBackground = <T>(start: () => T): T => {
  depth += 1;
  try {
    return start();
  } finally {
    depth -= 1;
  }
};
