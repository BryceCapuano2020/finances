import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { ROOMS, type Room, roomOf } from "../lib/hashRoute.ts";
import { roomHref, roomIcon, SIDEBAR_ROOMS } from "./nav.ts";

const RoomLink = ({
  room,
  active,
  badge,
}: {
  room: Room;
  active: boolean;
  badge?: number | undefined;
}) => {
  const Icon = roomIcon(room);
  return (
    <a href={roomHref(room)} className="room-link" aria-current={active ? "page" : undefined}>
      <span className="room-icon">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span>{room.label}</span>
      {badge ? <span className="badge">{badge}</span> : null}
    </a>
  );
};

export const Sidebar = ({
  route,
  badges,
  demo,
  sync,
  onSearch,
}: {
  route: string;
  badges?: Record<string, number>;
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
        <RoomLink
          key={room.id}
          room={room}
          active={current === room.id}
          badge={badges?.[room.pages[0]?.path ?? ""]}
        />
      ))}
      <div className="nav-foot">
        {demo ? <span className="chip accent">Demo</span> : null}
        <div className="nav-settings">
          <RoomLink
            room={ROOMS.settings}
            active={current === "settings"}
            badge={badges?.["/settings/rules"]}
          />
          {sync}
        </div>
      </div>
    </nav>
  );
};
