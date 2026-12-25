import type { DeletionFigure } from "@finances/core";
import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { readLocation, useRoute } from "../router.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { Lazy, lazyPart } from "./lazyPart.tsx";
import { Shortcuts } from "./Shortcuts.tsx";

// The palette is imported eagerly: keys typed right after its shortcut must reach a mounted input.
const sheet = lazyPart(() => import("./ShortcutSheet.tsx").then((m) => m.ShortcutSheet));

const erase = lazyPart(() => import("../screens/data/EraseDialog.tsx").then((m) => m.EraseDialog));

export const preloadLayers = [sheet.preload];

type Layer = "palette" | "help" | null;

interface OpenLayer {
  kind: Exclude<Layer, null>;
  path: string;
}

interface LayerApi {
  layer: Layer;
  openPalette: () => void;
  close: () => void;
  /** Stays open whatever route shows, so a running delete is never left behind. */
  erasing: DeletionFigure[] | null;
  setErasing: (figures: DeletionFigure[] | null) => void;
}

const Context = createContext<LayerApi>({
  layer: null,
  openPalette: () => {},
  close: () => {},
  erasing: null,
  setErasing: () => {},
});

export const useLayers = (): LayerApi => useContext(Context);

export const LayersProvider = ({ children }: { children: ReactNode }) => {
  const route = useRoute();
  const [opened, setOpened] = useState<OpenLayer | null>(null);
  const [erasing, setErasing] = useState<DeletionFigure[] | null>(null);
  const [seen, setSeen] = useState(route);
  if (seen !== route) {
    setSeen(route);
    if (opened && opened.path !== route) setOpened(null);
  }
  const layer = opened?.kind ?? null;
  const openPalette = useCallback(() => {
    if (!document.querySelector('[data-layer="palette"]'))
      setOpened({ kind: "palette", path: readLocation().path });
  }, []);
  const toggleHelp = useCallback(
    () =>
      setOpened((o) => (o?.kind === "help" ? null : { kind: "help", path: readLocation().path })),
    [],
  );
  const close = useCallback(() => setOpened(null), []);
  const api = useMemo(
    () => ({ layer, openPalette, close, erasing, setErasing }),
    [layer, openPalette, close, erasing],
  );
  return (
    <Context.Provider value={api}>
      {children}
      <Shortcuts onPalette={openPalette} onHelp={toggleHelp} />
    </Context.Provider>
  );
};

const Opened = () => {
  const { layer, close } = useLayers();
  const route = useRoute();
  if (layer === "palette") return <CommandPalette onClose={close} />;
  if (layer === "help")
    return (
      <Suspense fallback={null}>
        <Lazy part={sheet} props={{ route, onClose: close }} />
      </Suspense>
    );
  return null;
};

export const LayerOverlays = () => {
  const { erasing, setErasing } = useLayers();
  return (
    <>
      {erasing ? (
        <Suspense fallback={null}>
          <Lazy part={erase} props={{ figures: erasing, onClose: () => setErasing(null) }} />
        </Suspense>
      ) : null}
      <Opened />
    </>
  );
};
