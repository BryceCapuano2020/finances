export interface EarlyRead {
  response: Promise<Response>;
  abort: () => void;
  at: number;
}

declare global {
  interface Window {
    ingotEarly?: Map<string, EarlyRead>;
  }
}

const MAX_AGE_MS = 60_000;

export const takeEarly = (
  method: string,
  path: string,
  signal: AbortSignal,
): Promise<Response> | null => {
  const reads = typeof window === "undefined" ? undefined : window.ingotEarly;
  if (method !== "GET") reads?.clear();
  const read = reads?.get(path);
  if (!read) return null;
  reads?.delete(path);
  if (Date.now() - read.at > MAX_AGE_MS) return null;
  signal.addEventListener("abort", read.abort);
  return read.response;
};
