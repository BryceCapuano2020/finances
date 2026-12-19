import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

interface Size {
  raw: number;
  gzip: number;
}

interface Baseline {
  main: Size;
  total: Size;
}

const ALLOWANCE = 1.05;
const web = join(import.meta.dirname, "..");
const assets = join(web, "dist", "assets");
const baselineFile = join(web, "bundle-baseline.json");

const sizeOf = (file: string): Size => {
  const bytes = readFileSync(join(assets, file));
  return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
};

const add = (a: Size, b: Size): Size => ({ raw: a.raw + b.raw, gzip: a.gzip + b.gzip });

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;

const html = readFileSync(join(web, "dist", "index.html"), "utf8");
const entry = html.match(/<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/)?.[1];
if (!entry) throw new Error("no entry script in dist/index.html");

const files = readdirSync(assets).filter((f) => f.endsWith(".js") || f.endsWith(".css"));
const sizes = files.map((file) => ({ file, ...sizeOf(file) })).sort((a, b) => b.raw - a.raw);
const total = sizes.reduce<Size>((sum, s) => add(sum, s), { raw: 0, gzip: 0 });
const main = sizeOf(entry);

for (const s of sizes)
  console.log(`${s.file.padEnd(44)} ${kb(s.raw).padStart(10)} ${kb(s.gzip).padStart(10)} gzip`);
console.log(`main ${entry}: ${kb(main.raw)}, ${kb(main.gzip)} gzip`);
console.log(`total js and css: ${kb(total.raw)}, ${kb(total.gzip)} gzip`);

if (process.argv.includes("--write")) {
  writeFileSync(baselineFile, `${JSON.stringify({ main, total }, null, 2)}\n`);
  console.log(`wrote ${baselineFile}`);
} else {
  const baseline = JSON.parse(readFileSync(baselineFile, "utf8")) as Baseline;
  const over = (["main", "total"] as const).flatMap((name) =>
    (["raw", "gzip"] as const)
      .filter((unit) => ({ main, total })[name][unit] > baseline[name][unit] * ALLOWANCE)
      .map(
        (unit) =>
          `${name} ${unit} ${kb({ main, total }[name][unit])} is over ${kb(baseline[name][unit] * ALLOWANCE)} (baseline ${kb(baseline[name][unit])} plus 5%)`,
      ),
  );
  if (over.length) {
    console.error(over.join("\n"));
    console.error(
      "Shrink the bundle, or run `npm run size:baseline -w @finances/web` if the growth is intended.",
    );
    process.exit(1);
  }
}
