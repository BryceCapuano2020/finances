interface Chunk {
  type: "chunk";
  fileName: string;
  imports: string[];
  moduleIds: readonly string[];
  viteMetadata?: { importedCss: Set<string> };
}

export const roomFiles = (
  bundle: Record<string, Chunk | { type: "asset" }>,
  html: string,
  rooms: Record<string, string>,
): Record<string, string[]> => {
  const chunks = Object.values(bundle).filter((c): c is Chunk => c.type === "chunk");
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const filesOf = (room: string, module: string): string[] => {
    const screen = chunks.find((c) => c.moduleIds.some((id) => id.endsWith(`/src/${module}`)));
    if (!screen) throw new Error(`no chunk holds the screen of ${room}`);
    const files = new Set<string>();
    const seen = new Set<string>();
    const walk = (name: string): void => {
      const chunk = byName.get(name);
      if (seen.has(name) || !chunk) return;
      seen.add(name);
      files.add(`/${name}`);
      for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(`/${css}`);
      chunk.imports.forEach(walk);
    };
    walk(screen.fileName);
    return [...files].filter((file) => !html.includes(`"${file}"`));
  };
  return Object.fromEntries(
    Object.entries(rooms).map(([room, module]) => [room, filesOf(room, module)]),
  );
};
