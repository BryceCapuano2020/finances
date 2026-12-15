import type { Ids } from "./logger.ts";

export const TRACE_HEADER = "x-ingot-trace";
const SESSION_HEADER = "x-ingot-session";

const OPAQUE = /^[A-Za-z0-9_-]{8,64}$/;

const opaque = (value: string | null) => (value && OPAQUE.test(value) ? value : undefined);

export const idsFrom = (headers: Headers, newId: () => string = () => crypto.randomUUID()): Ids => {
  const sessionId = opaque(headers.get(SESSION_HEADER));
  return { traceId: opaque(headers.get(TRACE_HEADER)) ?? newId(), ...(sessionId && { sessionId }) };
};
