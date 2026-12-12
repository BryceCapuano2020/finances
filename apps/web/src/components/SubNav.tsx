import { Settings } from "lucide-react";
import { hasPages, ROOMS, roomOf } from "../lib/hashRoute.ts";

export const RoomHeader = ({
  route,
  badges,
}: {
  route: string;
  badges: Record<string, number>;
}) => {
  const room = roomOf(route);
  const pages = room && hasPages(room) ? room.pages : [];
  return (
    <header className="roomhead">
      {pages.length ? (
        <nav className="segmented" aria-label={room?.label}>
          {pages.map((page) => (
            <a
              key={page.path}
              href={`#${page.path}`}
              aria-current={route === page.path ? "page" : undefined}
            >
              {page.label}
              {badges[page.path] ? <span className="badge">{badges[page.path]}</span> : null}
            </a>
          ))}
        </nav>
      ) : null}
      <a
        className="gear"
        href={`#${ROOMS.settings.pages[0]?.path}`}
        aria-label="Settings"
        aria-current={room?.id === "settings" ? "page" : undefined}
      >
        <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
      </a>
    </header>
  );
};
