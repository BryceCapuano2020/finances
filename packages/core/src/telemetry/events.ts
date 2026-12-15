import { type ActionName, isActionName } from "./actions.ts";

type Kind = "string" | "number" | "boolean";

export const EVENT_FIELDS = {
  "request.done": {
    route: "string",
    status: "number",
    wallMs: "number",
    queries: "number",
    outcome: "string",
  },
  "plaid.exchange": { outcome: "string", itemRef: "string" },
  "link.confirm.step": { step: "string", rows: "number", of: "number" },
  "sync.run": { itemRef: "string", added: "number", removed: "number", outcome: "string" },
  "webhook.received": { type: "string" },
  "cron.run": { items: "number", outcome: "string" },
  "mcp.tool": { tool: "string", ok: "boolean", ms: "number" },
  "undo.batch": { kind: "string", rows: "number" },
  "client.error": { errorClass: "string", code: "string", action: "string", route: "string" },
} as const satisfies Record<string, Record<string, Kind>>;

export type EventName = keyof typeof EVENT_FIELDS;

type KindType = { string: string; number: number; boolean: boolean };

export type EventFields<N extends EventName> = {
  -readonly [K in keyof (typeof EVENT_FIELDS)[N]]: KindType[Extract<
    (typeof EVENT_FIELDS)[N][K],
    Kind
  >];
};

export const EVENT_NAMES = Object.keys(EVENT_FIELDS) as EventName[];

export const isEventName = (value: string): value is EventName =>
  Object.hasOwn(EVENT_FIELDS, value);

export const parseEventFields = <N extends EventName>(
  name: N,
  fields: Record<string, unknown>,
): EventFields<N> | null => {
  const shape: Record<string, Kind> = EVENT_FIELDS[name];
  const keys = Object.keys(fields);
  const exact =
    keys.length === Object.keys(shape).length &&
    keys.every((key) => key in shape && typeof fields[key] === shape[key]);
  return exact ? (fields as EventFields<N>) : null;
};

export type OutcomeLabel = "ok" | "error";

export const outcomeOfStatus = (status: number): OutcomeLabel => (status >= 500 ? "error" : "ok");

export const opaqueRef = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

export const KNOWN_ERROR_CODES = [
  "network",
  "timeout",
  "aborted",
  "http_4xx",
  "http_5xx",
  "parse",
  "render",
  "unknown",
] as const;

export interface ClientErrorPoint {
  kind: "client-error";
  errorClass: string;
  code: string;
  action: ActionName | "none";
  route: string;
}

const CLASS_SHAPE = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
const HASH_SHAPE = /^[0-9a-f]{8}$/;
const ROUTE_SHAPE = /^[A-Za-z0-9/:_-]{1,80}$/;

const isCode = (value: string) =>
  HASH_SHAPE.test(value) || (KNOWN_ERROR_CODES as readonly string[]).includes(value);

export const asClientError = (raw: unknown): ClientErrorPoint | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const { kind, errorClass, code, action, route } = raw as Record<string, unknown>;
  if (kind !== "client-error") return null;
  if (typeof errorClass !== "string" || !CLASS_SHAPE.test(errorClass)) return null;
  if (typeof code !== "string" || !isCode(code)) return null;
  if (typeof action !== "string" || (action !== "none" && !isActionName(action))) return null;
  if (typeof route !== "string" || !ROUTE_SHAPE.test(route)) return null;
  return { kind, errorClass, code, action: action as ActionName | "none", route };
};
