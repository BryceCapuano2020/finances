import type { ClientErrorCode } from "@finances/core";

const KNOWN_MESSAGES: ReadonlyArray<readonly [RegExp, ClientErrorCode]> = [
  [/^The request timed out$/, "timeout"],
  [/^Access expired$/, "access_expired"],
  [/^That item changed since\./, "changed_since"],
  [/^(GET|POST|PATCH|PUT|DELETE) \S+ 5\d\d$/, "http_5xx"],
  [/^(GET|POST|PATCH|PUT|DELETE) \S+ \d{3}$/, "http_4xx"],
];

export const codeFromMessage = (message: string): ClientErrorCode =>
  KNOWN_MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? "unknown";

export const codeFromStatus = (status: number): ClientErrorCode =>
  status === 408
    ? "timeout"
    : status === 401 || status === 403
      ? "access_expired"
      : status >= 500
        ? "http_5xx"
        : "http_4xx";

export const errorClassOf = (value: unknown): string => {
  const name = value instanceof Error ? value.name : "NonError";
  return /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(name) ? name : "Error";
};
