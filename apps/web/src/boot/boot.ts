import { firstReads, transactionsPath } from "../lib/firstReads.ts";
import { readBackfill } from "../lib/netWorthQuery.ts";
import { sessionId } from "../telemetry/session.ts";

const preload = (win: Window, href: string): void => {
  const kind = href.endsWith(".css") ? { rel: "preload", as: "style" } : { rel: "modulepreload" };
  const link = win.document.createElement("link");
  win.document.head.append(Object.assign(link, kind, { crossOrigin: "", href }));
};

export const boot = (win: Window, rooms: Record<string, string[]>): void => {
  const { pathname, search, hash } = win.location;
  if (pathname !== "/" || search) return;
  const [route, query] = hash.slice(1).split("?");
  const room = route || "/spending";
  if (!Object.hasOwn(rooms, room) || !win.navigator.onLine) return;
  for (const href of rooms[room] ?? []) preload(win, href);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { today, historyFrom, ...reads } = firstReads(
    new Date(),
    zone,
    readBackfill(win.localStorage),
  );
  const paths = Object.values(reads);
  if (route === "/spending/transactions" && query === undefined)
    paths.push(transactionsPath("", today));
  win.ingotEarly = new Map(
    paths.map((path) => {
      const controller = new AbortController();
      const response = fetch(path, {
        headers: { "x-ingot-session": sessionId(), "x-ingot-trace": crypto.randomUUID() },
        signal: controller.signal,
      });
      response.catch(() => undefined);
      return [path, { response, abort: () => controller.abort(), at: Date.now() }];
    }),
  );
};
