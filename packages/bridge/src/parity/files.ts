import { readdirSync, readFileSync } from "node:fs";

export type Files = Record<string, string>;

const root = new URL("../../../../", import.meta.url);

const SOURCES = [
  "apps/web/src",
  "apps/ios/Finances",
  "apps/ios/FinancesKit/Sources",
  "packages/bridge/src",
  "packages/views/src",
];

const isSource = (name: string) =>
  /\.(tsx?|swift)$/.test(name) && !/\.test\.tsx?$|(^|\/)parity\//.test(name);

export const read = (path: string): string => readFileSync(new URL(path, root), "utf8");

export const sources = (): Files =>
  Object.fromEntries(
    SOURCES.flatMap((folder) =>
      readdirSync(new URL(folder, root), { recursive: true, encoding: "utf8" })
        .filter(isSource)
        .map((name) => [`${folder}/${name}`, read(`${folder}/${name}`)]),
    ),
  );

export const file = (files: Files, path: string): string => {
  const text = files[path];
  if (text === undefined) throw new Error(`Parity cannot find ${path}`);
  return text;
};

export const block = (text: string, opening: string): string => {
  const found = new RegExp(`^${opening}\\b[^\\n]*\\{$([\\s\\S]*?)^\\};`, "m").exec(text)?.[1];
  if (!found) throw new Error(`Parity cannot find "${opening}"`);
  return found;
};
