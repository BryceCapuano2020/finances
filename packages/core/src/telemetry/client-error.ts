import { type ActionName, isActionName } from "./actions.ts";

export const CLIENT_ERROR_CODES = [
  "network",
  "timeout",
  "aborted",
  "http_4xx",
  "http_5xx",
  "parse",
  "render",
  "js_error",
  "unhandled_rejection",
  "access_expired",
  "changed_since",
  "unknown",
] as const;

export const CLIENT_ERROR_SURFACES = ["window", "boundary", "fetch", "alert", "toast"] as const;

export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number] | (string & {});
export type ClientErrorSurface = (typeof CLIENT_ERROR_SURFACES)[number];

export interface ClientErrorPoint {
  kind: "client-error";
  code: ClientErrorCode;
  surface: ClientErrorSurface;
  route: string;
  action: ActionName | "none";
  errorClass?: string;
  status?: number;
  sessionId?: string;
  traceId?: string;
}

const OPAQUE_ID = /^[A-Za-z0-9_-]{8,64}$/;
const HASH = /^[0-9a-f]{8}$/;
const CLASS = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
const ROUTE = /^[A-Za-z0-9/:_-]{1,80}$/;

export const isOpaqueId = (value: unknown): value is string =>
  typeof value === "string" && OPAQUE_ID.test(value);

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

const absentOr = <T>(value: unknown, valid: (v: unknown) => v is T) =>
  value === undefined || valid(value);

const isClass = (v: unknown): v is string => typeof v === "string" && CLASS.test(v);

const isStatus = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 599;

export const asClientError = (raw: unknown): ClientErrorPoint | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const { code, surface, route, action, errorClass, status, sessionId, traceId } = r;
  const valid =
    r.kind === "client-error" &&
    (isOneOf(CLIENT_ERROR_CODES, code) || (typeof code === "string" && HASH.test(code))) &&
    isOneOf(CLIENT_ERROR_SURFACES, surface) &&
    typeof route === "string" &&
    ROUTE.test(route) &&
    (action === "none" || (typeof action === "string" && isActionName(action))) &&
    absentOr(errorClass, isClass) &&
    absentOr(status, isStatus) &&
    (status === undefined || surface === "fetch") &&
    absentOr(sessionId, isOpaqueId) &&
    absentOr(traceId, isOpaqueId);
  if (!valid) return null;
  return {
    kind: "client-error",
    code: code as string,
    surface: surface as ClientErrorSurface,
    route: route as string,
    action: action as ActionName | "none",
    ...(errorClass !== undefined && { errorClass: errorClass as string }),
    ...(status !== undefined && { status: status as number }),
    ...(sessionId !== undefined && { sessionId: sessionId as string }),
    ...(traceId !== undefined && { traceId: traceId as string }),
  };
};
