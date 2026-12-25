import type { FirstRun } from "@finances/core";
import { useEffect } from "react";
import { Lazy, type LazyPart, lazyPart } from "./components/lazyPart.tsx";
import { objectOfPath, roomOf as pageRoomOf, panelObject } from "./lib/hashRoute.ts";

const objectView = () => import("./screens/objects/ObjectView.tsx");

const ROOMS: Record<string, LazyPart<object>> = {
  "/spending": lazyPart(() => import("./screens/Dashboard.tsx").then((m) => m.Dashboard)),
  "/spending/transactions": lazyPart(() =>
    import("./screens/Transactions.tsx").then((m) => m.Transactions),
  ),
  "/review": lazyPart(() => import("./screens/review/Review.tsx").then((m) => m.Review)),
  "/budget": lazyPart(() => import("./screens/Budget.tsx").then((m) => m.Budget)),
  "/budget/schedule": lazyPart(() =>
    import("./screens/schedule/Schedule.tsx").then((m) => m.Schedule),
  ),
  "/wealth": lazyPart(() => import("./screens/Accounts.tsx").then((m) => m.Accounts)),
  "/settings/categories": lazyPart(() =>
    import("./screens/Categories.tsx").then((m) => m.Categories),
  ),
  "/settings/rules": lazyPart(() => import("./screens/Rules.tsx").then((m) => m.Rules)),
  "/settings/connections": lazyPart(() =>
    import("./screens/Connections.tsx").then((m) => m.Connections),
  ),
  "/settings/connections/review": lazyPart(() =>
    import("./screens/connections/LinkReview.tsx").then((m) => m.LinkReview),
  ),
  "/settings/connections/duplicates": lazyPart(() =>
    import("./screens/connections/Duplicates.tsx").then((m) => m.Duplicates),
  ),
  "/settings/activity": lazyPart(() => import("./screens/Activity.tsx").then((m) => m.Activity)),
  "/settings/display": lazyPart(() => import("./screens/Display.tsx").then((m) => m.Display)),
  "/settings/agents": lazyPart(() => import("./screens/Agents.tsx").then((m) => m.Agents)),
  "/settings/data": lazyPart(() => import("./screens/Data.tsx").then((m) => m.Data)),
  "first-run": lazyPart(() => import("./screens/FirstRun.tsx").then((m) => m.FirstRun)),
  object: lazyPart(() => objectView().then((m) => m.ObjectPage)),
  panel: lazyPart(() => objectView().then((m) => m.ObjectPanel)),
};

const FALLBACK_ROOM = "/spending";

const part = (room: string) => ROOMS[room] ?? (ROOMS[FALLBACK_ROOM] as LazyPart<object>);

export const roomOf = (path: string): string => {
  if (objectOfPath(path)) return "object";
  return path in ROOMS ? path : FALLBACK_ROOM;
};

/** A person without data sees first run everywhere but Settings. */
export const shownRoom = (path: string, start: FirstRun | null): string =>
  start !== null && pageRoomOf(path)?.id !== "settings" ? "first-run" : roomOf(path);

export const loadRoom = (room: string) => part(room).preload();

export const loadOpened = ({ path, params }: { path: string; params: URLSearchParams }) =>
  Promise.all([loadRoom(roomOf(path)), panelObject(params) && loadRoom("panel")]);

// The attribute says every prefetched part has settled (run, or failed to load), so a timing test can
// measure an open without that work in front of it.
const prefetchParts = (more: (() => Promise<unknown>)[]): void => {
  // First run shows only to a person without data, so it loads when it opens.
  const rooms = Object.entries(ROOMS).filter(([room]) => room !== "first-run");
  const loaders = [...rooms.map(([, r]) => r.preload), ...more];
  Promise.allSettled(loaders.map((load) => load())).then(() => {
    document.documentElement.dataset.prefetched = "";
  });
};

export const PrefetchAfterPaint = ({ more }: { more: (() => Promise<unknown>)[] }) => {
  useEffect(() => {
    // An effect runs before the frame that shows this room. Wait for that frame, then for the
    // next task, so the downloads and parsing never sit in front of the first paint.
    let task: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      task = setTimeout(() => prefetchParts(more));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(task);
    };
  }, [more]);
  return null;
};

export const Room = ({ room }: { room: string }) => <Lazy part={part(room)} props={{}} />;
