export type Json = Record<string, unknown>;

export const rec = (v: unknown): Json =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};

export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";

export const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

export const cents = (v: unknown): number => Math.round((num(v) ?? 0) * 100);

export const tryParse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export const unwrap = (value: unknown): unknown => {
  let current = value;
  for (let i = 0; i < 4; i++) {
    if (typeof current === "string") {
      const parsed = tryParse(current);
      if (parsed === current) return current;
      current = parsed;
      continue;
    }
    const keys = Object.keys(rec(current));
    if (keys.length === 1 && keys[0] === "result") {
      current = rec(current).result;
      continue;
    }
    return current;
  }
  return current;
};

export const findArray = (value: unknown, key: string): unknown[] => {
  if (Array.isArray(value)) return value;
  return list(rec(value)[key]);
};

export const collectKey = (value: unknown, key: string, depth = 0): unknown[] => {
  if (depth > 4 || value === null || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap((v) => collectKey(v, key, depth + 1));
  const obj = value as Json;
  return Object.entries(obj).flatMap(([k, v]) =>
    k === key && Array.isArray(v) ? v : collectKey(v, key, depth + 1),
  );
};
