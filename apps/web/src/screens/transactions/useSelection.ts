import { MAX_ROWS_PER_CALL } from "@finances/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseHash } from "../../lib/hashRoute.ts";
import { back, pushState, replace } from "../../router.ts";

const held = () => window.history.state?.selecting === true;

const keep = (url: string) => {
  const here = window.location.hash;
  if (here !== url && parseHash(here).path === parseHash(url).path)
    replace(url, window.history.state);
};

const leave = (stay: string) => {
  window.addEventListener("popstate", () => keep(stay), { once: true });
  back();
};

export const useSelection = (visibleIds: string[], scope: string, url: string) => {
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [seen, setSeen] = useState(scope);
  if (seen !== scope) {
    setSeen(scope);
    if (picked) setPicked(new Set(visibleIds.filter((id) => picked.has(id))));
  }
  const chosen = useMemo(
    () => picked && new Set(visibleIds.filter((id) => picked.has(id)).slice(0, MAX_ROWS_PER_CALL)),
    [picked, visibleIds],
  );
  const kept = useRef(url);
  kept.current = url;
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    if (held()) leave(kept.current);
  }, []);
  const active = picked !== null;
  useEffect(() => {
    if (!active) return;
    const ended = (e: PopStateEvent) => {
      if (!e.state || e.state.selecting) return;
      setPicked(null);
      keep(kept.current);
    };
    window.addEventListener("popstate", ended);
    return () => window.removeEventListener("popstate", ended);
  }, [active]);
  return {
    chosen,
    start: (id?: string) => {
      if (!held()) pushState({ selecting: true });
      setPicked(new Set(id ? [id] : []));
    },
    toggle: (id: string) => {
      const next = new Set(chosen);
      if (!next.delete(id)) {
        if (next.size >= MAX_ROWS_PER_CALL) return false;
        next.add(id);
      }
      setPicked(next);
      return true;
    },
    all: () => setPicked(new Set(visibleIds)),
    none: () => setPicked(new Set()),
    drop: () => setPicked(null),
    done: () => {
      setPicked(null);
      if (held()) leave(kept.current);
    },
  };
};
