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
import { Lazy, lazyPart } from "./lazyPart.tsx";
import { Shortcuts } from "./Shortcuts.tsx";

const palette = lazyPart(() => import("./CommandPalette.tsx").then((m) => m.CommandPalette));
const sheet = lazyPart(() => import("./ShortcutSheet.tsx").then((m) => m.ShortcutSheet));

export const preloadLayers = [palette.preload, sheet.preload];

type Layer = "palette" | "help" | null;

interface Opened {
  kind: Exclude<Layer, null>;
  path: string;
}

interface LayerApi {
  layer: Layer;
  openPalette: () => void;
  close: () => void;
}

const Context = createContext<LayerApi>({ layer: null, openPalette: () => {}, close: () => {} });

export const useLayers = (): LayerApi => useContext(Context);

export const LayersProvider = ({ children }: { children: ReactNode }) => {
  const route = useRoute();
  const [opened, setOpened] = useState<Opened | null>(null);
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
  const api = useMemo(() => ({ layer, openPalette, close }), [layer, openPalette, close]);
  return (
    <Context.Provider value={api}>
      {children}
      <Shortcuts onPalette={openPalette} onHelp={toggleHelp} />
    </Context.Provider>
  );
};

export const LayerOverlays = () => {
  const { layer, close } = useLayers();
  const route = useRoute();
  if (layer === "palette")
    return (
      <Suspense fallback={null}>
        <Lazy part={palette} props={{ onClose: close }} />
      </Suspense>
    );
  if (layer === "help")
    return (
      <Suspense fallback={null}>
        <Lazy part={sheet} props={{ route, onClose: close }} />
      </Suspense>
    );
  return null;
};
