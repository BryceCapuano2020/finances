import { readFileSync } from "node:fs";
import { printView, views } from "../src/index.ts";

process.stdout.write(
  `${printView(views, process.argv.slice(2), (path) => readFileSync(path, "utf8"))}\n`,
);
