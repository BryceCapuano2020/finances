import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { views } from "@finances/views";
import type { Files } from "./files.ts";
import { pathAt, pattern } from "./paths.ts";

const within = (files: Files, folder: string) =>
  Object.entries(files).filter(([name]) => name.startsWith(folder));

export const iphoneScreens = (files: Files): string[] =>
  within(files, "apps/ios/Finances/").flatMap(([, text]) =>
    [...text.matchAll(/struct (\w+)Screen: View\b/g)].map((m) => m[1] ?? ""),
  );

export const iphonePages = (files: Files): string[] => {
  const text = files["apps/ios/Finances/App/Destination.swift"] ?? "";
  const cases = /enum Destination\b[^{]*\{([^}]*)\}/.exec(text)?.[1] ?? "";
  const names = cases.replace(/\([^)]*\)/g, "");
  return [...names.matchAll(/(?:case |, )(\w+)/g)].map((m) => m[1] ?? "");
};

export const iphonePreferences = (): string[] => {
  const view = JSON.stringify(views.display?.({ snapshot: demoSnapshot(), today: DEMO_TODAY }, {}));
  return [...view.matchAll(/"key":"(\w+)"/g)].map((m) => m[1] ?? "");
};

const typescriptWrites = (name: string, text: string): string[] => {
  const calls = [...text.matchAll(/\brequest\(\s*"(POST|PATCH|PUT|DELETE)",\s*/g)].flatMap((m) => {
    const path = pathAt(text, m.index + m[0].length);
    return path === null ? [] : [`${m[1]} ${pattern(path)}`];
  });
  if (!name.startsWith("packages/views/src/activity/")) return calls;
  const actions = [...text.matchAll(/[`"](api\/[^`"]*\/(?:undo|resume))[`"]/g)];
  return [...calls, ...actions.map((m) => `POST ${pattern(m[1] ?? "")}`)];
};

const swiftWrites = (text: string, all: string): string[] => {
  const requests = [
    ...text.matchAll(/ApiRequest\(\s*method: \.(post|patch|put|delete), path: /g),
  ].flatMap((m) => {
    const at = m.index + m[0].length;
    const helper = /^(\w+)\(/.exec(text.slice(at))?.[1];
    const returned =
      helper && new RegExp(`func ${helper}\\([\\s\\S]*?return "([^\\n]*)"`).exec(all)?.[1];
    const path = returned || pathAt(text, at);
    return path === null ? [] : [`${m[1]?.toUpperCase()} ${pattern(path)}`];
  });
  const linkSteps = [...text.matchAll(/\bsettleLink\(id, "(\w+)"/g)];
  return [...requests, ...linkSteps.map((m) => `POST api/plaid/items/:/${m[1]}`)];
};

export const iphoneWrites = (files: Files): string[] => {
  const typescript = [
    ...within(files, "packages/bridge/src/"),
    ...within(files, "packages/views/src/"),
  ].flatMap(([name, text]) => typescriptWrites(name, text));
  const swift = [
    ...within(files, "apps/ios/Finances/"),
    ...within(files, "apps/ios/FinancesKit/Sources/"),
  ];
  const all = swift.map(([, text]) => text).join("\n");
  return [...typescript, ...swift.flatMap(([, text]) => swiftWrites(text, all))];
};
