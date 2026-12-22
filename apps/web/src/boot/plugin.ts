import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "vite";
import { roomFiles } from "./closure.ts";
import { ROOM_MODULES } from "./rooms.ts";

const APP_SCRIPT = '<script type="module"';

const compile = async (files: Record<string, string[]>): Promise<string> => {
  const built = await build({
    configFile: false,
    logLevel: "error",
    publicDir: false,
    define: { __ROOM_FILES__: JSON.stringify(files) },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL("./entry.ts", import.meta.url)),
        formats: ["iife"],
        name: "boot",
      },
    },
  });
  const [result] = [built].flat();
  if (!result || !("output" in result)) throw new Error("the boot script did not build");
  return result.output[0].code;
};

export const bootScript = (): Plugin => ({
  name: "boot-script",
  apply: "build",
  generateBundle: {
    order: "post",
    async handler(_options, bundle) {
      const page = bundle["index.html"];
      if (page?.type !== "asset") throw new Error("no index.html to add the boot script to");
      const html = String(page.source);
      if (!html.includes(APP_SCRIPT)) throw new Error("no app script in index.html");
      const code = await compile(roomFiles(bundle, html, ROOM_MODULES));
      const hash = createHash("sha256").update(code).digest("base64url").slice(0, 8);
      const fileName = `assets/boot-${hash}.js`;
      this.emitFile({ type: "asset", fileName, source: code });
      page.source = html.replace(
        APP_SCRIPT,
        `<script src="/${fileName}"></script>\n    ${APP_SCRIPT}`,
      );
    },
  },
});
