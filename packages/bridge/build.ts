import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

export const OUTPUT = new URL("dist/shared.js", import.meta.url);

export const bundle = async (): Promise<string> => {
  const result = await build({
    absWorkingDir: fileURLToPath(new URL(".", import.meta.url)),
    entryPoints: ["src/index.ts"],
    bundle: true,
    format: "iife",
    platform: "neutral",
    target: "es2022",
    write: false,
  });
  return result.outputFiles[0]?.text ?? "";
};

if (import.meta.main) {
  mkdirSync(new URL(".", OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, await bundle());
}
