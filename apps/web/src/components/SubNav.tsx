import { Settings } from "lucide-react";
import { useEffect, useRef } from "react";
import { hasPages, ROOMS, roomOf } from "../lib/hashRoute.ts";
import { usePageHref } from "./nav.ts";

export const RoomHeader = ({ route }: { route: string }) => {
  const room = roomOf(route);
  const pages = room && hasPages(room) ? room.pages : [];
  const pageHref = usePageHref();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>(`[data-path="${route}"]`);
    if (nav.current && current)
      nav.current.scrollLeft = current.offsetLeft + current.offsetWidth - nav.current.clientWidth;
  }, [route]);
  return (
    <header className="roomhead">
      {pages.length ? (
        <nav ref={nav} className="segmented" aria-label={room?.label}>
          {pages.map((page) => (
            <a
              key={page.path}
              href={room ? pageHref(room, page.path) : `#${page.path}`}
              data-path={page.path}
              aria-current={route === page.path ? "page" : undefined}
            >
              {page.label}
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
