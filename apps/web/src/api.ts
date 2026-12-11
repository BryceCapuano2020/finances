export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const res = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : null,
  });
  const text = await res.text();
  if (!res.ok) {
    const message = (() => {
      try {
        return (JSON.parse(text) as { error?: string }).error;
      } catch {
        return undefined;
      }
    })();
    throw new ApiError(res.status, message ?? `${method} ${path} ${res.status}`);
  }
  return (text ? JSON.parse(text) : undefined) as T;
};

export const getJson = <T>(path: string): Promise<T> => request<T>("GET", path);
export const patchJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PATCH", path, body);
export const postJson = <T>(path: string, body: unknown = {}): Promise<T> =>
  request<T>("POST", path, body);
export const putJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PUT", path, body);
export const deleteJson = <T>(path: string): Promise<T> => request<T>("DELETE", path);

export const errorMessage = (e: unknown): string =>
  e instanceof Error ? e.message : "Request failed";
