import type { Apply, World } from "./world.ts";

export interface Request {
  method: "GET" | "PATCH" | "POST" | "PUT" | "DELETE";
  path: string;
  body?: string;
}

export interface Reply {
  id?: string;
  changeId?: string | null;
  skipped?: { id: string }[];
}

export interface Change {
  label: string | null;
  apply: Apply;
  requests: Request[];
  id?: string;
  row?: string | undefined;
  removes?: string[];
  reread?: boolean;
  settle?: (replies: Reply[]) => Apply;
  settledLabel?: (replies: Reply[]) => string | null;
  undo?: (replies: Reply[], world: World) => Change;
}

export const request = (method: Request["method"], path: string, body?: object): Request => ({
  method,
  path,
  ...(body ? { body: JSON.stringify(body) } : {}),
});

export const serverId = (reply: Reply | undefined, fallback: string): string =>
  reply?.id ?? fallback;
