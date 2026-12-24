const UNITS = [
  { size: 1, digits: 0, mark: "" },
  { size: 1e3, digits: 1, mark: "K" },
  { size: 1e6, digits: 2, mark: "M" },
  { size: 1e9, digits: 2, mark: "B" },
];

/** Shortens a number for reading at a glance: 949, 30.2K, 1.25M, 2.5B. */
export const shortNumber = (value: number): string => {
  if (!Number.isFinite(value)) throw new RangeError(`Not a finite number: ${value}`);
  const fitted = UNITS.map(({ size, digits, mark }) => {
    const scale = 10 ** digits;
    return { size, mark, count: Math.round(Math.abs(value) / (size / scale)) / scale };
  });
  const unit = fitted.find((u, i) => u.count * u.size < (UNITS[i + 1]?.size ?? Infinity));
  const text = `${unit?.count}${unit?.mark}`;
  return value < 0 && text !== "0" ? `-${text}` : text;
};
