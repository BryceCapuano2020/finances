import { roomOf } from "../lib/hashRoute.ts";
import { roomHref, roomIcon, TAB_ROOMS } from "./nav.ts";

export const TabBar = ({ route }: { route: string }) => {
  const current = roomOf(route)?.id;
  return (
    <nav className="tabbar" aria-label="Tabs">
      {TAB_ROOMS.map((room) => {
        const Icon = roomIcon(room);
        return (
          <a
            key={room.id}
            href={roomHref(room)}
            aria-current={current === room.id ? "page" : undefined}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{room.label}</span>
          </a>
        );
      })}
    </nav>
  );
};
