import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { useRoute } from "../router.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { Shortcuts } from "./Shortcuts.tsx";

type Layer = "palette" | "help" | null;

interface LayerApi {
  layer: Layer;
  openPalette: () => void;
  close: () => void;
}

const Context = createContext<LayerApi>({ layer: null, openPalette: () => {}, close: () => {} });

export const useLayers = (): LayerApi => useContext(Context);

export const LayersProvider = ({ children }: { children: ReactNode }) => {
  const route = useRoute();
  const [layer, setLayer] = useState<Layer>(null);
  const [seen, setSeen] = useState(route);
  if (seen !== route) {
    setSeen(route);
    setLayer(null);
  }
  const openPalette = useCallback(() => {
    if (document.querySelector('[data-layer="palette"]')) return;
    for (const ghost of document.querySelectorAll(".palette.leaving, .scrim.leaving"))
      ghost.remove();
    setLayer("palette");
  }, []);
  const toggleHelp = useCallback(() => setLayer((l) => (l === "help" ? null : "help")), []);
  const close = useCallback(() => setLayer(null), []);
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
