import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { hasPages, ROOMS, type Room, roomOf } from "../lib/hashRoute.ts";
import { roomIcon, SIDEBAR_ROOMS, useRoomHref } from "./nav.ts";
import { FigureVisual, figureText, type LiveFigures } from "./RoomFigure.tsx";

const RoomLink = ({
  room,
  active,
  badge,
  badgePath,
  figures,
}: {
  room: Room;
  active: boolean;
  badge?: number | undefined;
  badgePath?: string | undefined;
  figures?: LiveFigures | undefined;
}) => {
  const Icon = roomIcon(room);
  const roomHref = useRoomHref();
  const figure = figures ? figureText(room.id, figures) : null;
  return (
    <a
      href={badge && badgePath ? `#${badgePath}` : roomHref(room)}
      className="room-link"
      aria-current={active ? (hasPages(room) ? "true" : "page") : undefined}
    >
      <span className="room-icon">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      {figures && figure ? (
        <span className="room-body">
          <span className="room-label">{room.label}</span>
          <span className="room-figure">{figure}</span>
          <FigureVisual id={room.id} figures={figures} />
        </span>
      ) : (
        <span>{room.label}</span>
      )}
      {badge ? <span className="badge">{badge}</span> : null}
    </a>
  );
};

const RoomPages = ({
  room,
  route,
  badges,
}: {
  room: Room;
  route: string;
  badges?: Record<string, number> | undefined;
}) =>
  hasPages(room) ? (
    <div className="nav-pages">
      {room.pages.map((page) => (
        <a
          key={page.path}
          href={`#${page.path}`}
          aria-current={route === page.path ? "page" : undefined}
        >
          {page.label}
          {badges?.[page.path] ? <span className="badge">{badges[page.path]}</span> : null}
        </a>
      ))}
    </div>
  ) : null;

export const Sidebar = ({
  route,
  badges,
  figures,
  demo,
  sync,
  onSearch,
}: {
  route: string;
  badges?: Record<string, number>;
  figures?: LiveFigures;
  demo: boolean;
  sync?: ReactNode;
  onSearch: () => void;
}) => {
  const current = roomOf(route)?.id;
  return (
    <nav className="nav" aria-label="Main">
      <button type="button" className="nav-search" onClick={onSearch}>
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>Search</span>
        <kbd>⌘K</kbd>
      </button>
      {SIDEBAR_ROOMS.map((room) => (
        <div key={room.id} className="nav-room">
          <RoomLink room={room} active={current === room.id} figures={figures} />
          {current === room.id ? <RoomPages room={room} route={route} badges={badges} /> : null}
        </div>
      ))}
      <div className="nav-foot">
        {demo ? <span className="chip accent">Demo</span> : null}
        <div className="nav-settings">
          <RoomLink
            room={ROOMS.settings}
            active={current === "settings"}
            badge={badges?.["/settings/rules"]}
            badgePath="/settings/rules"
          />
          {sync}
        </div>
        {current === "settings" ? (
          <RoomPages room={ROOMS.settings} route={route} badges={badges} />
        ) : null}
      </div>
    </nav>
  );
};
