import { AgentError, invalidInput } from "./errors.ts";

export const MAX_PAGE_ROWS = 200;
export const MAX_RESULT_TOKENS = 25_000;
const ROW_BUDGET_TOKENS = 22_000;
const CHARS_PER_TOKEN = 3;

export interface Page<T> {
  rows: T[];
  next_cursor: string | null;
}

export const estimateTokens = (value: unknown): number =>
  Math.ceil(JSON.stringify(value).length / CHARS_PER_TOKEN);

const fingerprint = (text: string): string => {
  let hash = 5381;
  for (const char of text) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
};

const encode = (offset: number, query: string): string =>
  btoa(JSON.stringify({ o: offset, q: fingerprint(query) }))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

export const readCursor = (cursor: string | null | undefined, query: string): number => {
  if (cursor === undefined || cursor === null || cursor === "") return 0;
  const refuse = () =>
    invalidInput(
      "cursor does not belong to this request",
      "Pass the next_cursor from the previous page together with the same other arguments.",
    );
  try {
    const padded = cursor.replaceAll("-", "+").replaceAll("_", "/");
    const decoded = JSON.parse(atob(padded)) as { o?: unknown; q?: unknown };
    if (!Number.isSafeInteger(decoded.o) || (decoded.o as number) < 0) throw refuse();
    if (decoded.q !== fingerprint(query)) throw refuse();
    return decoded.o as number;
  } catch (error) {
    throw error instanceof AgentError ? error : refuse();
  }
};

export const pageLimit = (limit: number | undefined, fallback = 50): number =>
  Math.min(Math.max(1, limit ?? fallback), MAX_PAGE_ROWS);

export const paginate = <T>(
  fetched: readonly T[],
  { limit, offset, query }: { limit: number; offset: number; query: string },
): Page<T> => {
  const wanted = pageLimit(limit);
  const rows: T[] = [];
  let tokens = 0;
  for (const row of fetched.slice(0, wanted)) {
    const cost = estimateTokens(row);
    if (rows.length > 0 && tokens + cost > ROW_BUDGET_TOKENS) break;
    rows.push(row);
    tokens += cost;
  }
  const more = rows.length < fetched.length;
  return { rows, next_cursor: more ? encode(offset + rows.length, query) : null };
};

export const guardSize = <T>(result: T, fix: string): T => {
  if (estimateTokens(result) <= MAX_RESULT_TOKENS) return result;
  throw new AgentError({
    code: "too_many_rows",
    message: "result is too large to return in one piece",
    fix,
  });
};
