import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseSync } from "vite";
import { expect, it } from "vitest";
import { isSlop } from "../e2e/copy-words.ts";

const root = join(__dirname, "../../..");
const SHIPPED = ["apps/web/src", "apps/api/src", "apps/ios", "packages/core/src"];
const SKIPPED = /\.test\.tsx?$|Tests?\b|fixture|node_modules|\.build|\/test\//i;
const LABELS = ["aria-label", "alt", "label", "placeholder", "title"];
const NOT_COPY = ["class", "className"];

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );

type Node = { type?: string; [key: string]: unknown };

const textOf = (node: Node): string | null => {
  if (node.type === "JSXText") return node.value as string;
  if (node.type === "TemplateElement") return (node.value as { raw: string }).raw;
  return node.type === "Literal" && typeof node.value === "string" ? node.value : null;
};

/** Screen text, labels and any string with a space. A lone word elsewhere is a name, not copy. */
const copyIn = (node: unknown, shown = false): string[] => {
  if (Array.isArray(node)) return node.flatMap((n) => copyIn(n, shown));
  if (!node || typeof node !== "object") return [];
  const at = node as Node;
  if (at.type === "ImportDeclaration") return [];
  const text = textOf(at)?.trim();
  if (text !== undefined)
    return text && (shown || at.type === "JSXText" || /\s/.test(text)) ? [text] : [];
  const attribute = at.type === "JSXAttribute" ? (at.name as { name: string }).name : "";
  if (NOT_COPY.includes(attribute)) return [];
  const label = LABELS.includes(attribute);
  return Object.values(at).flatMap((child) => copyIn(child, shown || label));
};

const stringsOf = (file: string): string[] => {
  const code = readFileSync(file, "utf8");
  if (file.endsWith(".swift"))
    return [...code.matchAll(/"((?:\\.|[^"\\\n])*)"/g)].map((m) => m[1] ?? "");
  return copyIn(parseSync(file, code).program);
};

const files = SHIPPED.flatMap((dir) => walk(join(root, dir))).filter(
  (f) => /\.(tsx?|swift)$/.test(f) && !SKIPPED.test(relative(root, f)),
);

it("reads labels, screen text, toasts and errors", () => {
  const code = `toast.refuse("Please wait"); const a = <p title="Unlock">Great!</p>;
    throw new Error("Just retry"); navigate("x");`;
  const found = copyIn(parseSync("a.tsx", code).program).filter(isSlop);
  expect(found).toEqual(["Please wait", "Unlock", "Great!", "Just retry"]);
});

it("leaves alone words that are fine where they stand", () => {
  expect(["Synced just now", "—", "Adjust", "Great-grandparent"].filter(isSlop)).toEqual([
    "Great-grandparent",
  ]);
});

it("keeps slop out of the app's own copy", () => {
  const hits = files.flatMap((file) =>
    stringsOf(file)
      .filter(isSlop)
      .map((text) => `${relative(root, file)}: ${text}`),
  );
  expect(files.length).toBeGreaterThan(300);
  expect(hits).toEqual([]);
});
