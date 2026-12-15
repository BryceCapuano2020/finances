import { Search, Settings } from "lucide-react";
import { useEffect, useRef } from "react";
import { hasPages, parentPage, ROOMS, roomOf } from "../lib/hashRoute.ts";
import { action } from "../telemetry/action.ts";
import { useLayers } from "./Layers.tsx";
import { usePageHref } from "./nav.ts";

export const RoomHeader = ({ route }: { route: string }) => {
  const room = roomOf(route);
  const pages = room && hasPages(room) ? room.pages : [];
  const pageHref = usePageHref();
  const nav = useRef<HTMLElement>(null);
  const { openPalette } = useLayers();
  useEffect(() => {
    nav.current
      ?.querySelector<HTMLElement>(`[data-path="${route}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [route]);
  return (
    <header className="roomhead">
      {pages.length ? (
        <nav ref={nav} className="segmented" aria-label={room?.label} data-scroll-x>
          {pages.map((page) => (
            <a
              key={page.path}
              href={room ? pageHref(room, page.path) : `#${page.path}`}
              data-path={page.path}
              aria-current={parentPage(route) === page.path ? "page" : undefined}
            >
              {page.label}
            </a>
          ))}
        </nav>
      ) : null}
      <div className="roomhead-end">
        <button
          type="button"
          className="gear"
          aria-label="Search"
          {...action("search.open")}
          onClick={openPalette}
        >
          <Search size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <a
          className="gear"
          href={`#${ROOMS.settings.pages[0]?.path}`}
          aria-label="Settings"
          aria-current={room?.id === "settings" ? "page" : undefined}
        >
          <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>
    </header>
  );
};
