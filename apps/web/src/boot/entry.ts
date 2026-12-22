import { boot } from "./boot.ts";

declare const __ROOM_FILES__: Record<string, string[]>;

boot(window, __ROOM_FILES__);
