import { isFlushing } from "./lib/delayedCommit.ts";
import { takeEarly } from "./lib/earlyReads.ts";
import { codeFromStatus } from "./telemetry/errors.ts";
import { reportError, requestHeaders, trackRequest } from "./telemetry/index.ts";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

class NetworkError extends TypeError {
  constructor() {
    super("Offline");
  }
}

const REQUEST_TIMEOUT_MS = 20_000;

interface SendOptions {
  caller?: AbortSignal | undefined;
  headOnly?: boolean;
  timeoutMs?: number | undefined;
}

const send = async (
  method: string,
  path: string,
  body?: unknown,
  { caller, headOnly, timeoutMs = REQUEST_TIMEOUT_MS }: SendOptions = {},
) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const stop = () => controller.abort();
  caller?.addEventListener("abort", stop);
  const finishRequest = trackRequest();
  try {
    if (caller?.aborted) throw new DOMException("The request was replaced", "AbortError");
    const init: RequestInit = {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...requestHeaders() },
      body: body ? JSON.stringify(body) : null,
      signal: controller.signal,
      // WebKit drops a request from a page that is unloading unless it is kept alive. Only then,
      // because the browser refuses a large body on a kept-alive request.
      keepalive: isFlushing(),
      ...(headOnly ? { redirect: "manual" as const } : {}),
    };
    const early = takeEarly(method, path, controller.signal);
    const res = await (early ? early.catch(() => fetch(path, init)) : fetch(path, init));
    const unread = headOnly && res.ok && !isSignIn(res);
    const text = unread ? "" : await res.text();
    if (unread) controller.abort();
    finishRequest(res);
    return { res, text };
  } catch (e) {
    if (caller?.aborted) throw e;
    if (controller.signal.aborted) {
      reportError("timeout", { surface: "fetch", status: 408 });
      throw new ApiError(408, "The request timed out");
    }
    reportError("network", { surface: "fetch" });
    throw new NetworkError();
  } finally {
    finishRequest();
    clearTimeout(timer);
    caller?.removeEventListener("abort", stop);
  }
};

const expired = () => new ApiError(401, "Access expired");

const isSignIn = (res: Response) =>
  res.type === "opaqueredirect" ||
  res.status === 403 ||
  Boolean(res.headers.get("content-type")?.includes("text/html"));

const refuse = (method: string, path: string, res: Response, text: string) => {
  if (res.status === 414) {
    reportError(codeFromStatus(res.status), { surface: "fetch", status: res.status });
    throw new ApiError(res.status, "Too many picks to load. Remove some.");
  }
  if (isSignIn(res)) {
    reportError("access_expired", { surface: "fetch", status: res.status });
    throw expired();
  }
  if (!res.ok) {
    reportError(codeFromStatus(res.status), { surface: "fetch", status: res.status });
    const body = (() => {
      try {
        return JSON.parse(text) as { error?: string; message?: string };
      } catch {
        return {};
      }
    })();
    const message = body.error ?? `${method} ${path} ${res.status}`;
    throw new ApiError(res.status, message, body.message, body);
  }
};

let writes = 0;
let unanswered = 0;
const waiting: Array<() => void> = [];
export const writesSent = (): number => writes;
export const writesSettled = (): Promise<void> =>
  unanswered ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve();

const isSave = (method: string, path: string): boolean =>
  method !== "GET" && path !== "/api/plaid/sync";

const write = async <T>(answer: () => Promise<T>): Promise<T> => {
  unanswered += 1;
  try {
    return await answer();
  } finally {
    unanswered -= 1;
    if (!unanswered) for (const resolve of waiting.splice(0)) resolve();
  }
};

const request = async <T>(
  method: string,
  path: string,
  body?: unknown,
  options?: SendOptions,
): Promise<T> => {
  if (method !== "GET") writes += 1;
  const answer = () => send(method, path, body, options);
  const { res, text } = await (isSave(method, path) ? write(answer) : answer());
  refuse(method, path, res, text);
  return (text ? JSON.parse(text) : undefined) as T;
};

export const checkDownload = async (path: string): Promise<void> => {
  const { res, text } = await send("GET", path, undefined, { headOnly: true });
  refuse("GET", path, res, text);
};

export const getJson = <T>(path: string, caller?: AbortSignal): Promise<T> =>
  request<T>("GET", path, undefined, { caller });
export const patchJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PATCH", path, body);
export const postJson = <T>(path: string, body: unknown = {}, timeoutMs?: number): Promise<T> =>
  request<T>("POST", path, body, { timeoutMs });
export const putJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PUT", path, body);
export const deleteJson = <T>(path: string, body?: unknown): Promise<T> =>
  request<T>("DELETE", path, body);

export type Refusal = string & { readonly refusal: true };

export const errorMessage = (e: unknown): Refusal =>
  (e instanceof Error ? e.message : "Request failed") as Refusal;
