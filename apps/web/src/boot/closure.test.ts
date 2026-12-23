import { describe, expect, it } from "vitest";
import { roomFiles } from "./closure.ts";

const chunk = (
  fileName: string,
  imports: string[] = [],
  moduleIds: string[] = [],
  css: string[] = [],
) => ({
  type: "chunk" as const,
  fileName,
  imports,
  moduleIds,
  viteMetadata: { importedCss: new Set(css) },
});

const BUNDLE = Object.fromEntries(
  [
    chunk("assets/index.js", ["assets/shared.js"], ["/w/src/main.tsx"]),
    chunk("assets/shared.js", [], [], ["assets/shared.css"]),
    chunk("assets/Home.js", ["assets/shared.js", "assets/eye.js"], ["/w/src/screens/Home.tsx"]),
    chunk("assets/eye.js", ["assets/pen.js"], [], ["assets/eye.css"]),
    chunk("assets/pen.js"),
  ].map((c) => [c.fileName, c]),
);
const HTML = '<script src="/assets/index.js"></script><link href="/assets/shared.js">';

describe("roomFiles", () => {
  it("lists every script and style the room needs that the page does not already name", () => {
    expect(roomFiles(BUNDLE, HTML, { "/spending": "screens/Home.tsx" })).toEqual({
      "/spending": [
        "/assets/Home.js",
        "/assets/shared.css",
        "/assets/eye.js",
        "/assets/eye.css",
        "/assets/pen.js",
      ],
    });
  });

  it("fails the build when a room's screen is in no chunk", () => {
    expect(() => roomFiles(BUNDLE, HTML, { "/budget": "screens/Budget.tsx" })).toThrow("/budget");
  });
});
