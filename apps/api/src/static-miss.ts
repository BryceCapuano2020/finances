export const WORKER_PATHS = [
  "/api/*",
  "/auth/*",
  "/webhooks/*",
  "/health",
  "/mcp",
  "/mcp/*",
  "/oauth/*",
  "/.well-known/oauth-*",
];

export const isWorkerPath = (path: string) =>
  WORKER_PATHS.some((rule) =>
    rule.endsWith("*") ? path.startsWith(rule.slice(0, -1)) : path === rule,
  );

const canonical = (path: string) => {
  try {
    return decodeURIComponent(path).replace(/\/+/g, "/");
  } catch {
    return path;
  }
};

export const staticMiss = (request: Request, assets: Fetcher): Promise<Response> | null => {
  const { pathname, search } = new URL(request.url);
  if (isWorkerPath(pathname)) return null;
  const path = canonical(pathname);
  if (path.startsWith("/assets/"))
    return Promise.resolve(
      new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } }),
    );
  if (isWorkerPath(path))
    return Promise.resolve(
      new Response(null, { status: 307, headers: { Location: encodeURI(path) + search } }),
    );
  return assets.fetch(new Request(new URL("/", request.url), request));
};
