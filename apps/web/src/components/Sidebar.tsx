import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { hasPages, ROOMS, type Room, roomOf } from "../lib/hashRoute.ts";
import { badgeLabel } from "../lib/navBadges.ts";
import { useLayers } from "./Layers.tsx";
import { roomIcon, SIDEBAR_ROOMS, usePageHref, useRoomHref } from "./nav.ts";
import { FigureVisual, figureMonth, figureText, type LiveFigures } from "./RoomFigure.tsx";

const RoomLink = ({
  room,
  active,
  figures,
  loading = false,
}: {
  room: Room;
  active: boolean;
  figures?: LiveFigures | undefined;
  loading?: boolean;
}) => {
  const Icon = roomIcon(room);
  const roomHref = useRoomHref();
  const figure = figures ? figureText(room.id, figures) : null;
  const waiting = room.id === "review" && (figures?.review.count ?? 0) > 0;
  return (
    <a
      href={roomHref(room)}
      className={waiting ? "room-link waiting" : "room-link"}
      aria-current={active ? (hasPages(room) ? "true" : "page") : undefined}
    >
      <span className="room-icon">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      {figures && figure ? (
        <span className="room-body">
          <span className="room-label">
            {room.label}
            <span className="room-month">{figureMonth(room.id, figures)}</span>
          </span>
          <span className="room-figure">{figure}</span>
          <FigureVisual id={room.id} figures={figures} />
        </span>
      ) : loading && room.id !== "plan" ? (
        <span className="room-body">
          <span className="room-label">{room.label}</span>
          <span className="room-figure">&nbsp;</span>
          <span className={`figure-visual pending ${room.id}`} aria-hidden="true" />
        </span>
      ) : (
        <span>{room.label}</span>
      )}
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
}) => {
  const pageHref = usePageHref();
  return hasPages(room) ? (
    <div className="nav-pages">
      {room.pages.map((page) => {
        const count = badges?.[page.path];
        return (
          <a
            key={page.path}
            href={pageHref(room, page.path)}
            aria-current={route === page.path ? "page" : undefined}
          >
            {page.label}
            {count ? (
              <span
                className="badge"
                role="img"
                title={badgeLabel(page.path, count)}
                aria-label={badgeLabel(page.path, count)}
              >
                {count}
              </span>
            ) : null}
          </a>
        );
      })}
    </div>
  ) : null;
};

export const Sidebar = ({
  route,
  badges,
  figures,
  demo,
  sync,
}: {
  route: string;
  badges?: Record<string, number>;
  figures?: LiveFigures;
  demo: boolean;
  sync?: ReactNode;
}) => {
  const current = roomOf(route)?.id;
  const { openPalette } = useLayers();
  return (
    <nav className="nav" aria-label="Main">
      <button type="button" className="nav-search" onClick={openPalette}>
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>Search</span>
        <kbd>⌘K</kbd>
      </button>
      {SIDEBAR_ROOMS.map((room) => (
        <div key={room.id} className="nav-room">
          <RoomLink room={room} active={current === room.id} figures={figures} loading={!figures} />
          {current === room.id ? <RoomPages room={room} route={route} badges={badges} /> : null}
        </div>
      ))}
      <div className="nav-foot">
        <div className="nav-meta">
          {demo ? <span className="chip accent">Demo</span> : null}
          {sync}
        </div>
        <RoomLink room={ROOMS.settings} active={current === "settings"} />
        {current === "settings" ? (
          <RoomPages room={ROOMS.settings} route={route} badges={badges} />
        ) : null}
      </div>
    </nav>
  );
};
