import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { readLocation, useRoute } from "../router.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { Shortcuts } from "./Shortcuts.tsx";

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
  if (layer === "palette") return <CommandPalette onClose={close} />;
  if (layer === "help") return <ShortcutSheet route={route} onClose={close} />;
  return null;
};
