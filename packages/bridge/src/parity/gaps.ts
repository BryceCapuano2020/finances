import type { Files } from "./files.ts";
import { iphonePages, iphonePreferences, iphoneScreens, iphoneWrites } from "./iphone.ts";
import { webPages, webPreferences, webRooms, webWrites } from "./web.ts";

const missing = (kind: string, web: string[], iphone: string[]) => {
  if (web.length === 0 || iphone.length === 0) throw new Error(`Parity found no ${kind}s`);
  return web.filter((item) => !iphone.includes(item)).map((item) => `${kind} ${item}`);
};

export const gaps = (files: Files, preferences = webPreferences()): string[] => {
  const screens = iphoneScreens(files);
  const rooms = webRooms(files);
  const built = rooms.filter((room) => screens.includes(room.screen)).map((room) => room.path);
  return [
    ...missing(
      "room",
      rooms.map((room) => room.path),
      built,
    ),
    ...missing("page", webPages(files), iphonePages(files)),
    ...missing("preference", preferences, iphonePreferences()),
    ...missing("write", webWrites(files), iphoneWrites(files)),
  ].sort();
};

export const written = (doc: string): string[] => {
  const table = doc.split("### Not on the iPhone\n")[1]?.split(/^#/m)[0] ?? "";
  const rows = [...table.matchAll(/^\| `([^`]+)` \| (.*?) \|$/gm)];
  const vague = rows.filter(([, , reason = ""]) => !/^(To build|Not planned)\. \S/.test(reason));
  if (rows.length === 0 || vague.length > 0)
    throw new Error(
      `docs/ios.md "Not on the iPhone" needs rows whose reason starts "To build." or "Not planned." and then says more. ${vague.map((row) => row[1]).join(", ")}`,
    );
  return rows.map((row) => row[1] ?? "");
};
