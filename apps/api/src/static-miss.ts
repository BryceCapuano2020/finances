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

export const staticMiss = (request: Request, assets: Fetcher): Promise<Response> | null => {
  const { pathname } = new URL(request.url);
  if (isWorkerPath(pathname)) return null;
  if (pathname.startsWith("/assets/"))
    return Promise.resolve(
      new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } }),
    );
  return assets.fetch(new Request(new URL("/", request.url), request));
};
