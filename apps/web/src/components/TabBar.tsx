import { roomOf } from "../lib/hashRoute.ts";
import { roomIcon, TAB_ROOMS, useRoomHref } from "./nav.ts";
import { ReviewDot } from "./ReviewDot.tsx";

export const TabBar = ({
  route,
  reviewWaiting,
}: {
  route: string;
  reviewWaiting: string | null;
}) => {
  const current = roomOf(route)?.id;
  const roomHref = useRoomHref();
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
            {room.id === "review" && reviewWaiting ? <ReviewDot label={reviewWaiting} /> : null}
          </a>
        );
      })}
    </nav>
  );
};
