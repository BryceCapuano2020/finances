export const upperBound = <T>(sorted: T[], key: string, keyOf: (item: T) => string): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (keyOf(sorted[mid] as T) <= key) low = mid + 1;
    else high = mid;
  }
  return low;
};
