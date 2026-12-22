import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOM_MODULES } from "./rooms.ts";

describe("room modules", () => {
  it("names the screens rooms.tsx loads for the first load rooms", () => {
    const source = readFileSync(new URL("../rooms.tsx", import.meta.url), "utf8");
    const routes = [
      ...source.matchAll(/"(\/[^"]*)": lazyPart\(\(\) =>\s*import\("\.\/([^"]+)"\)/g),
    ];
    const screens = Object.fromEntries(routes.map(([, route, file]) => [route, file]));
    expect(Object.keys(ROOM_MODULES)).toEqual(["/spending", "/spending/transactions", "/wealth"]);
    expect(screens).toMatchObject(ROOM_MODULES);
  });
});
