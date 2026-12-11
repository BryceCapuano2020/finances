const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const res = await fetch(path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : null,
  });
  if (!res.ok) throw new Error(`${method} ${path} ${res.status}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
};

export const getJson = <T>(path: string): Promise<T> => request<T>("GET", path);
export const patchJson = <T>(path: string, body: unknown): Promise<T> =>
  request<T>("PATCH", path, body);
export const postJson = <T>(path: string): Promise<T> => request<T>("POST", path, {});
