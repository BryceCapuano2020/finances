import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { hasPages, parentPage, ROOMS, type Room, roomOf } from "../lib/hashRoute.ts";
import { useLayers } from "./Layers.tsx";
import { roomIcon, SIDEBAR_ROOMS, usePageHref, useRoomHref } from "./nav.ts";
import { Reveal } from "./Reveal.tsx";
import { ReviewDot } from "./ReviewDot.tsx";

const RoomLink = ({
  room,
  active,
  waiting = false,
}: {
  room: Room;
  active: boolean;
  waiting?: boolean;
}) => {
  const Icon = roomIcon(room);
  const roomHref = useRoomHref();
  return (
    <a
      href={roomHref(room)}
      className="room-link"
      aria-current={active ? (hasPages(room) ? "true" : "page") : undefined}
    >
      <span className="room-icon">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span>{room.label}</span>
      {waiting ? <ReviewDot /> : null}
    </a>
  );
};

const RoomPages = ({ room, route }: { room: Room; route: string }) => {
  const pageHref = usePageHref();
  return hasPages(room) ? (
    <div className="nav-pages">
      {room.pages.map((page) => (
        <a
          key={page.path}
          href={pageHref(room, page.path)}
          aria-current={parentPage(route) === page.path ? "page" : undefined}
        >
          {page.label}
        </a>
      ))}
    </div>
  ) : null;
};

export const Sidebar = ({
  route,
  reviewWaiting = false,
  demo,
  sync,
}: {
  route: string;
  reviewWaiting?: boolean;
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
          <RoomLink
            room={room}
            active={current === room.id}
            waiting={room.id === "review" && reviewWaiting}
          />
          <Reveal open={current === room.id}>
            <RoomPages room={room} route={route} />
          </Reveal>
        </div>
      ))}
      <div className="nav-foot">
        <div className="nav-meta">
          {demo ? <span className="chip accent">Demo</span> : null}
          {sync}
        </div>
        <RoomLink room={ROOMS.settings} active={current === "settings"} />
        <Reveal open={current === "settings"}>
          <RoomPages room={ROOMS.settings} route={route} />
        </Reveal>
      </div>
    </nav>
  );
};
