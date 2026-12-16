export type Hit = { line: number; rule: string; text: string };

const CENTS = String.raw`[\w.]*cents\w*\b(?!\s*\()`;
const CAST = String.raw`(?:!|\s+as\s+\w+)*`;
const OP = String.raw`(?:[+\-*/%]=?)(?![>=])`;

const RULES: { rule: string; pattern: RegExp }[] = [
  {
    rule: "arithmetic",
    pattern: new RegExp(String.raw`${CENTS}${CAST}[)\]]*\s*(?<![+\-*/%])${OP}`, "i"),
  },
  {
    rule: "arithmetic",
    pattern: new RegExp(
      String.raw`[\w)\]]\s*(?<!\b(?:return|yield|case|typeof|void|else)\s*)(?<![.+\-*/%])${OP}\s*\(*${CENTS}`,
      "i",
    ),
  },
  {
    rule: "comparison",
    pattern: new RegExp(
      String.raw`${CENTS}${CAST}[)\]]*\s*(?:(?<![=>])[<>]=?(?!>)|[!=]==?)\s*\(*${CENTS}`,
      "i",
    ),
  },
];

const BRACKET_NAME = /\[\s*["'`](\w+)["'`]\s*\]/g;

const EXEMPT_FILES: Record<string, string> = { "lib/moneyInput.ts": "input" };
const EXEMPT_DIRS: Record<string, string> = { "telemetry/": "durations" };

export const isScanned = (file: string): boolean =>
  /\.tsx?$/.test(file) &&
  !/\.(test|e2e)\./.test(file) &&
  !(file in EXEMPT_FILES) &&
  !Object.keys(EXEMPT_DIRS).some((dir) => file.startsWith(dir));

const SUMMING_REDUCE =
  /^[\s\S]*(?<![=<>])[+-](?!>)[\s\S]*,\s*0(?:\.0)?(?:\s+(?:as|satisfies)\s+\w+)?\s*,?\s*\)$/;

const DOLLAR_SCALE = /[/*]\s*(?:100|DOLLAR|CENTS_PER_DOLLAR)\b/;
const MONEY_WORD = /cents|dollar/i;

type Mode = "code" | "line" | "block" | "'" | '"' | "`";

const QUOTES = new Set(["'", '"', "`"]);

const blankStrings = (code: string): string => {
  let out = "";
  const braces: boolean[] = [];
  let mode: Mode = "code";
  for (let i = 0; i < code.length; i++) {
    const c = code[i] ?? "";
    const next = code[i + 1] ?? "";
    const blank = c === "\n" ? "\n" : " ";
    if (mode === "code") {
      if (c === "/" && (next === "/" || next === "*")) {
        mode = next === "/" ? "line" : "block";
        out += " ";
      } else if (QUOTES.has(c)) {
        mode = c as Mode;
        out += c;
      } else {
        if (c === "{") braces.push(false);
        if (c === "}" && braces.pop()) mode = "`";
        out += c;
      }
    } else if (mode === "line") {
      if (c === "\n") mode = "code";
      out += blank;
    } else if (mode === "block") {
      const close = c === "*" && next === "/";
      if (close) mode = "code";
      out += close ? "  " : blank;
      if (close) i++;
    } else if (c === "\\") {
      out += blank + (next === "\n" ? "\n" : " ");
      i++;
    } else if (c === mode) {
      mode = "code";
      out += c;
    } else if (mode === "`" && c === "$" && next === "{") {
      braces.push(true);
      mode = "code";
      out += "${";
      i++;
    } else {
      out += blank;
    }
  }
  return out.replace(/\b(data|aria)-/g, "$1_");
};

const callSpan = (code: string, open: number): string => {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "(") depth++;
    if (code[i] === ")" && --depth === 0) return code.slice(open, i + 1);
  }
  return code.slice(open);
};

const lineOf = (code: string, index: number) => code.slice(0, index).split("\n").length;

export const moneyMath = (source: string): Hit[] => {
  const code = blankStrings(source.replace(BRACKET_NAME, ".$1"));
  const lines = code.split("\n");
  const original = source.split("\n");
  const hits: Hit[] = [];
  const add = (line: number, rule: string) =>
    hits.push({ line, rule, text: (original[line - 1] ?? "").trim() });

  lines.forEach((text, i) => {
    for (const { rule, pattern } of RULES) if (pattern.test(text)) add(i + 1, rule);
    if (DOLLAR_SCALE.test(text) && MONEY_WORD.test(text) && !text.includes("%"))
      add(i + 1, "dollar-scale");
  });

  for (const m of code.matchAll(/\.reduce(?:Right)?(?:<[^>]*>)?\(/g)) {
    const span = callSpan(code, m.index + m[0].length - 1);
    if (SUMMING_REDUCE.test(span)) add(lineOf(code, m.index), "reduce");
  }

  for (const m of code.matchAll(/Math\.(?:round|floor|ceil|trunc)\(/g)) {
    const span = callSpan(code, m.index + m[0].length - 1);
    if (new RegExp(CENTS, "i").test(span) || DOLLAR_SCALE.test(span))
      add(lineOf(code, m.index), "rounding");
  }

  const seen = new Set<string>();
  return hits
    .sort((a, b) => a.line - b.line)
    .filter((h) => !seen.has(`${h.line}:${h.rule}`) && seen.add(`${h.line}:${h.rule}`));
};
