import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");

const SOURCE = /\.(ts|tsx)$/;
const SKIP = /(\.test\.tsx?|\.e2e\.ts)$/;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

export const sourceFiles = (...dirs: string[]): string[] =>
  dirs
    .map((d) => join(ROOT, d))
    .filter(existsSync)
    .flatMap(walk)
    .filter((f) => SOURCE.test(f) && !SKIP.test(f))
    .map((f) => relative(ROOT, f))
    .sort();

export const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

export const count = (text: string, pattern: RegExp) =>
  [...text.matchAll(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`))].length;
