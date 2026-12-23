const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&quot;": '"',
  "&#x27;": "'",
  "&lt;": "<",
  "&gt;": ">",
};

const decode = (text: string): string =>
  text.replace(/&(amp|quot|#x27|lt|gt);/g, (m) => ENTITIES[m] ?? m);

export const tokens = (html: string): string[] =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<svg[\s\S]*?<\/svg>/g, "<i></i>")
    .split(/<[^>]*>/)
    .map((t) => decode(t).trim())
    .filter((t) => t !== "");

export const element = (html: string, opening: RegExp): string => {
  const start = html.search(opening);
  if (start < 0) return "";
  const tag = /^<(\w+)/.exec(html.slice(start))?.[1] ?? "div";
  const each = new RegExp(`<(/?)${tag}[\\s>]`, "g");
  each.lastIndex = start;
  let depth = 0;
  for (let m = each.exec(html); m; m = each.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index);
  }
  return html.slice(start);
};

export const section = (html: string, label: string): string =>
  element(html, new RegExp(`<section[^>]*aria-label="${label}"`));

export const attributes = (html: string, name: string): string[] =>
  [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => decode(m[1] ?? ""));
