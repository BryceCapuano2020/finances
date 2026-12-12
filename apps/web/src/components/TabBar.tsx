import { roomOf } from "../lib/hashRoute.ts";
import { roomIcon, TAB_ROOMS, useRoomHref } from "./nav.ts";
import { figureText, type LiveFigures } from "./RoomFigure.tsx";

export const TabBar = ({ route, figures }: { route: string; figures?: LiveFigures }) => {
  const current = roomOf(route)?.id;
  const roomHref = useRoomHref();
  return (
    <nav className="tabbar" aria-label="Tabs">
      {TAB_ROOMS.map((room) => {
        const Icon = roomIcon(room);
        const figure = figures ? figureText(room.id, figures, true) : null;
        return (
          <a
            key={room.id}
            href={roomHref(room)}
            aria-current={current === room.id ? "page" : undefined}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{room.label}</span>
            {figure ? <span className="tab-figure">{figure}</span> : null}
          </a>
        );
      })}
    </nav>
  );
};
