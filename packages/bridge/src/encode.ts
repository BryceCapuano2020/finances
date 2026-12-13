const plain = (_: string, value: unknown): unknown => {
  if (value instanceof Map) return Object.fromEntries(value);
  if (value instanceof Set) return [...value];
  return value;
};

export const encode = (value: unknown): string => JSON.stringify(value ?? null, plain);
