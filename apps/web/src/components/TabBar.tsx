import type { RoomFigures } from "@finances/core";
import { roomOf } from "../lib/hashRoute.ts";
import { roomHref, roomIcon, TAB_ROOMS } from "./nav.ts";
import { figureText } from "./RoomFigure.tsx";

export const TabBar = ({ route, figures }: { route: string; figures?: RoomFigures }) => {
  const current = roomOf(route)?.id;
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
