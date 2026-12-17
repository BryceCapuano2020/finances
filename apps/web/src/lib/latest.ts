/** Hands out a token per request so a slow, older response can tell it is no longer the newest. */
export const createLatest = () => {
  let current = 0;
  return {
    next: (): number => {
      current += 1;
      return current;
    },
    isLatest: (token: number): boolean => token === current,
  };
};
