import { PREFERENCES, type PreferenceSpec } from "@finances/core";
import { block, type Files, file } from "./files.ts";
import { pathAt, pattern } from "./paths.ts";

const COMPONENT_SCREENS: Record<string, string> = { Dashboard: "Overview", Accounts: "Wealth" };
const NOT_ROOMS = ["object", "panel"];

export const webRooms = (files: Files) => {
  const rooms = block(file(files, "apps/web/src/rooms.tsx"), "const ROOMS");
  const parsed = [...rooms.matchAll(/^ {2}"?([^\s":]+)"?: lazyPart\([\s\S]*?\bm\.(\w+)\)/gm)];
  if (parsed.length !== rooms.split("lazyPart(").length - 1)
    throw new Error("Cannot read every room in apps/web/src/rooms.tsx");
  return parsed
    .map(([, path = "", component = ""]) => ({
      path: path.replace(/^\//, ""),
      screen: COMPONENT_SCREENS[component] ?? component,
    }))
    .filter((room) => !NOT_ROOMS.includes(room.path));
};

export const webPages = (files: Files): string[] => {
  const roots = block(file(files, "apps/web/src/lib/hashRoute.ts"), "const OBJECT_ROOTS");
  return [...roots.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1] ?? "");
};

export const webPreferences = (specs: Record<string, object> = PREFERENCES): string[] =>
  Object.entries(specs)
    .filter(([, spec]) => (spec as PreferenceSpec).onDisplayPage)
    .map(([key]) => key);

const METHODS = { postJson: "POST", patchJson: "PATCH", putJson: "PUT", deleteJson: "DELETE" };

export const webWrites = (files: Files): string[] => {
  const writes = new Set<string>();
  for (const [name, text] of Object.entries(files)) {
    if (!name.startsWith("apps/web/src/") || name === "apps/web/src/api.ts") continue;
    const code = text.replace(/^import [^;]*;/gm, "");
    for (const match of code.matchAll(/\b(postJson|patchJson|putJson|deleteJson)\b/g)) {
      const path = pathAt(code, afterOpening(code, match.index + match[0].length));
      if (path === null)
        throw new Error(
          `Cannot read the path of ${match[0]} in ${name}. Call it directly, with the path written there or in a const in the same file.`,
        );
      writes.add(`${METHODS[match[0] as keyof typeof METHODS]} ${pattern(path)}`);
    }
  }
  return [...writes];
};

const afterOpening = (code: string, from: number): number => {
  let at = from;
  let depth = 0;
  while (code[at] === "<" || depth > 0) {
    if (code[at] === "<") depth += 1;
    if (code[at] === ">") depth -= 1;
    at += 1;
    if (at >= code.length) return at;
  }
  if (code[at] !== "(") return code.length;
  return code.length - code.slice(at + 1).trimStart().length;
};
