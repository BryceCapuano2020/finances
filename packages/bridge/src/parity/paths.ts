const LITERAL = /^(["'`])((?:\$\{[^}]*\}|(?!\1)[^\n])*)\1/;

const defined = (code: string, name: string, before: number): string | null => {
  const definition = new RegExp(
    `\\b(?:const|let) ${name}\\s*=\\s*(?:\\([^)]*\\)\\s*(?::[^=]+)?=>\\s*)?`,
    "g",
  );
  const last = [...code.slice(0, before).matchAll(definition)].at(-1);
  return last ? pathAt(code, last.index + last[0].length) : null;
};

export const pathAt = (code: string, at: number): string | null => {
  const rest = code.slice(at);
  const literal = LITERAL.exec(rest)?.[2];
  if (literal === undefined) {
    const name = /^(\w+)\s*[(,);\n]/.exec(rest)?.[1];
    return name ? defined(code, name, at) : null;
  }
  const head = /^\$\{(\w+)(?:\([^)]*\))?\}/.exec(literal);
  if (!head) return literal;
  const prefix = defined(code, head[1] ?? "", at);
  return prefix === null ? null : prefix + literal.slice(head[0].length);
};

export const pattern = (path: string): string =>
  path
    .replace(/\\\((?:[^()]|\([^()]*\))*\)/g, ":")
    .replace(/\$\{[^}]*\}/g, ":")
    .replace(/\?.*$/, "")
    .replace(/^\//, "");
