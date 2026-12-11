const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  return value;
};

const isEmpty = (body: unknown) =>
  body === undefined ||
  body === null ||
  (typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0);

export const canonicalPayload = (path: string, query: string, body: unknown) =>
  JSON.stringify(sortKeys({ content: isEmpty(body) ? null : body, path, query }));

export const sign = async (consumerKey: string, path: string, query: string, body: unknown) => {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(consumerKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(canonicalPayload(path, query, body)),
  );
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
};
