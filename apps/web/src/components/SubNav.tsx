import { Settings } from "lucide-react";
import { hasPages, ROOMS, roomOf } from "../lib/hashRoute.ts";
import { badgeLabel } from "../lib/navBadges.ts";
import { usePageHref } from "./nav.ts";

export const RoomHeader = ({
  route,
  badges,
}: {
  route: string;
  badges: Record<string, number>;
}) => {
  const room = roomOf(route);
  const pages = room && hasPages(room) ? room.pages : [];
  const pageHref = usePageHref();
  return (
    <header className="roomhead">
      {pages.length ? (
        <nav className="segmented" aria-label={room?.label}>
          {pages.map((page) => (
            <a
              key={page.path}
              href={room ? pageHref(room, page.path) : `#${page.path}`}
              aria-current={route === page.path ? "page" : undefined}
            >
              {page.label}
              {badges[page.path] ? (
                <span
                  className="badge"
                  role="img"
                  title={badgeLabel(page.path, badges[page.path] ?? 0)}
                  aria-label={badgeLabel(page.path, badges[page.path] ?? 0)}
                >
                  {badges[page.path]}
                </span>
              ) : null}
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
