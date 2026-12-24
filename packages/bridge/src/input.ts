export type Input = Record<string, unknown>;

const isObject = (value: unknown): value is Input =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const parseInput = (json: string): Input => {
  const value: unknown = JSON.parse(json);
  if (!isObject(value)) throw new Error("Input must be a JSON object");
  return value;
};

export const text = (input: Input, key: string): string => {
  const value = input[key];
  if (typeof value !== "string") throw new Error(`${key} must be a string`);
  return value;
};

export const num = (input: Input, key: string): number => {
  const value = input[key];
  if (typeof value !== "number") throw new Error(`${key} must be a number`);
  return value;
};

export const flag = (input: Input, key: string): boolean => {
  const value = input[key];
  if (typeof value !== "boolean") throw new Error(`${key} must be true or false`);
  return value;
};

export const object = (input: Input, key: string): Input => {
  const value = input[key];
  if (!isObject(value)) throw new Error(`${key} must be an object`);
  return value;
};

export const isoDate = (input: Input, key: string): string => {
  const value = text(input, key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${key} must be YYYY-MM-DD`);
  return value;
};
