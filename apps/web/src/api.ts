import { isFlushing } from "./lib/delayedCommit.ts";
import { takeEarly } from "./lib/earlyReads.ts";
import { codeFromStatus } from "./telemetry/errors.ts";
import { reportError, requestHeaders, trackRequest } from "./telemetry/index.ts";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: string,
  ) {
    super(message);
  }
}

export class NetworkError extends TypeError {
  constructor() {
    super("Offline");
  }
}

export const REQUEST_TIMEOUT_MS = 20_000;

const send = async (
  method: string,
  path: string,
  body?: unknown,
  caller?: AbortSignal,
  headOnly = false,
) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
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
    throw new ApiError(res.status, body.error ?? `${method} ${path} ${res.status}`, body.message);
  }
};

let writes = 0;
export const writesSent = (): number => writes;

const request = async <T>(
  method: string,
  path: string,
  body?: unknown,
  caller?: AbortSignal,
): Promise<T> => {
  if (method !== "GET") writes += 1;
  const { res, text } = await send(method, path, body, caller);
  refuse(method, path, res, text);
  return (text ? JSON.parse(text) : undefined) as T;
};

export const checkDownload = async (path: string): Promise<void> => {
  const { res, text } = await send("GET", path, undefined, undefined, true);
  refuse("GET", path, res, text);
};

export const getJson = <T>(path: string, caller?: AbortSignal): Promise<T> =>
  request<T>("GET", path, undefined, caller);
export const patchJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PATCH", path, body);
export const postJson = <T>(path: string, body: unknown = {}): Promise<T> =>
  request<T>("POST", path, body);
export const putJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PUT", path, body);
export const deleteJson = <T>(path: string, body?: unknown): Promise<T> =>
  request<T>("DELETE", path, body);

const refused = new Set<string>();
const REFUSAL_TEXT =
  /^Could not |^Revoke failed$|^Already undone$|^Transaction not found$|changed since|cannot be undone| not updated$/;

export const errorMessage = (e: unknown): string => {
  const message = e instanceof Error ? e.message : "Request failed";
  refused.add(message);
  return message;
};

export const isRefusal = (message: string): boolean =>
  refused.has(message) || REFUSAL_TEXT.test(message);
