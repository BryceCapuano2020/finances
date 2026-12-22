import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// The built app behind a real server. Request interception loses a request sent while the page
// unloads, so only the server can say what arrived.
const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
};

export const serveApp = async (answer: (path: string) => unknown) => {
  const writes: string[] = [];
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    if (pathname.startsWith("/api/")) {
      if (req.method !== "GET") writes.push(`${req.method} ${pathname}`);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(req.method === "GET" ? answer(pathname) : {}));
      return;
    }
    const file = pathname === "/" ? "index.html" : normalize(pathname);
    try {
      const body = await readFile(join(DIST, file));
      res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    writes,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
};
